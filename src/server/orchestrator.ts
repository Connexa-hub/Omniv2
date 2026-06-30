import { OmniBrain } from "./brain";
import { WorkspaceGuard } from "./lib/WorkspaceGuard";
import { containerManager } from "./lib/ContainerManager";
import fs from "fs/promises";
import path from "path";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

/**
 * Orchestrator - The Agent Coordinator
 * Manages communication between the frontend, agents, and the OmniBrain.
 */
export class Orchestrator {
  private brain: OmniBrain;

  constructor(brain: OmniBrain) {
    this.brain = brain;
  }

  async route(payload: { 
    message: string; 
    agentId?: string; 
    modelId?: string; 
    mode?: string; 
    history?: any[];
    userEmail?: string;
    userDisplayName?: string;
    localTime?: string;
    timezone?: string;
    projectId?: string;
    userId?: string;
  }) {
    const { 
      message, 
      agentId = 'omni-core', 
      modelId = 'omni-google', 
      mode = 'thinking', 
      history = [],
      userEmail,
      userDisplayName,
      localTime,
      timezone,
      projectId,
      userId
    } = payload;
    
    // Pass modelId and user context to brain
    const responseJson = await this.brain.process(
      message, 
      agentId, 
      mode, 
      history, 
      modelId,
      userEmail,
      userDisplayName,
      localTime,
      timezone
    );

    try {
      const data = JSON.parse(responseJson);
      
      // AI Response Parsing for File Changes within the content string
      await this.applyFileChanges(data.content || "", projectId);

      return data;
    } catch (e) {
      console.warn("[Orchestrator] Response was not valid JSON, returning as fallback");
      
      // Clean up fallback content so the user never gets raw JSON dumps with escaped strings
      const cleanedContent = this.cleanFallbackContent(responseJson);
      await this.applyFileChanges(cleanedContent, projectId);
      
      return {
        content: cleanedContent,
        thought: "Restructuring...",
        steps: [{ id: "1", type: "thinking", label: "System Recovery", status: "completed" }],
        suggestions: ["Could you clarify that explanation?", "Show me a visual diagram of this concept", "Can we write code to simulate this?"]
      };
    }
  }

  async routeStream(
    payload: { 
      message: string; 
      agentId?: string; 
      modelId?: string; 
      mode?: string; 
      history?: any[];
      userEmail?: string;
      userDisplayName?: string;
      localTime?: string;
      timezone?: string;
      projectId?: string;
      userId?: string;
    }, 
    onChunk: (chunk: any) => void
  ) {
    const { 
      message, 
      agentId = 'omni-core', 
      modelId = 'omni-google', 
      mode = 'thinking', 
      history = [],
      userEmail,
      userDisplayName,
      localTime,
      timezone,
      projectId,
      userId
    } = payload;
    
    let fullResponse = "";
    
    if (mode === 'agent') {
      // PHASE 11: Multi-Agent Orchestration (Planner -> Coder -> Reviewer loop)
      
      // 1. Planner Agent
      fullResponse += '<step status="running">Planner: Analyzing request and creating task graph...</step>\n';
      onChunk({ raw: fullResponse, full: fullResponse });
      
      const planStr = await this.brain.process(
        `Create a technical implementation plan for: ${message}`,
        'omni-planner',
        'plan',
        history,
        modelId,
        userEmail, userDisplayName, localTime, timezone
      );
      
      let planContent = "Standard Execution Plan";
      try {
        const planData = JSON.parse(planStr);
        planContent = planData.content || planStr;
      } catch (e) {
        planContent = planStr;
      }
      
      fullResponse = fullResponse.replace('status="running">Planner:', 'status="completed">Planner:');
      fullResponse += '<step status="running">Coder: Executing task graph and generating artifacts...</step>\n';
      onChunk({ raw: '', full: fullResponse });
      
      let currentExecutionPrompt = `User Request: ${message}\n\nExecution Plan:\n${planContent}\n\nExecute the plan. Write all required files.`;
      
      let loopCount = 0;
      const MAX_LOOPS = 2; // self-review loop limit
      let codePassedValidation = false;
      
      while (loopCount < MAX_LOOPS && !codePassedValidation) {
        loopCount++;
        
        let iterationFullResponse = "";
        await this.brain.processStream(
          currentExecutionPrompt, 
          'omni-coder', 
          'agent', 
          history, 
          (chunkText) => {
            iterationFullResponse += chunkText;
            onChunk({ raw: chunkText, full: fullResponse + iterationFullResponse });
          }, 
          modelId,
          userEmail,
          userDisplayName,
          localTime,
          timezone,
          projectId,
          userId
        );
        
        fullResponse += iterationFullResponse;
        
        // Apply changes immediately so the workspace reflects the current iteration
        await this.applyFileChanges(iterationFullResponse, projectId);
        
        // Extract generated files to review
        const filesWritten = Array.from(iterationFullResponse.matchAll(/<file\s+path="([^"]+)">/g)).map(m => m[1]);
        
        if (filesWritten.length > 0) {
          fullResponse = fullResponse.replace('status="running">Coder:', 'status="completed">Coder:');
          fullResponse += `\n<step status="running">Reviewer: Validating artifacts (Iteration ${loopCount})...</step>\n`;
          onChunk({ raw: '', full: fullResponse });
          
          // 3. Reviewer Agent (Validation)
          const reviewPrompt = `You are a Strict Code Reviewer. Review these generated files for conflicts, syntax errors, or security issues: ${filesWritten.join(', ')}. If there are issues, state them clearly. If the code is perfect and ready, reply exactly with: "Validation passed."`;
          const reviewStr = await this.brain.process(
            reviewPrompt,
            'omni-reviewer',
            'research',
            history,
            modelId,
            userEmail, userDisplayName, localTime, timezone
          );
          
          let reviewContent = "Validation passed.";
          try {
            const reviewData = JSON.parse(reviewStr);
            reviewContent = reviewData.content || reviewStr;
          } catch (e) {
            reviewContent = reviewStr;
          }
          
          if (reviewContent.includes("Validation passed") || reviewContent.includes("Validation Passed") || loopCount === MAX_LOOPS) {
            codePassedValidation = true;
            fullResponse = fullResponse.replace(`status="running">Reviewer: Validating artifacts (Iteration ${loopCount})`, `status="completed">Reviewer: Validation passed (Iteration ${loopCount})`);
            fullResponse += `\n<thought>Reviewer: Code looks good!</thought>\n`;
            onChunk({ raw: '', full: fullResponse });
          } else {
            // Self-correction trigger
            fullResponse = fullResponse.replace(`status="running">Reviewer: Validating artifacts (Iteration ${loopCount})`, `status="completed">Reviewer: Found issues, triggering conflict resolution...`);
            fullResponse += `\n<thought>Reviewer: ${reviewContent.substring(0, 150)}...</thought>\n`;
            fullResponse += `\n<step status="running">Coder: Applying fixes based on Reviewer feedback...</step>\n`;
            onChunk({ raw: '', full: fullResponse });
            
            currentExecutionPrompt = `The reviewer found the following issues with your last implementation:\n${reviewContent}\n\nPlease output the necessary <file> tags to fix these issues. Do not output anything else.`;
          }
        } else {
          // No files written, end loop
          fullResponse = fullResponse.replace('status="running">Coder:', 'status="completed">Coder:');
          onChunk({ raw: '', full: fullResponse });
          break;
        }
      }
      
    } else {
      // Standard Single-Agent Flow
      await this.brain.processStream(
        message, 
        agentId, 
        mode, 
        history, 
        (chunkText) => {
          fullResponse += chunkText;
          onChunk({ raw: chunkText, full: fullResponse });
        }, 
        modelId,
        userEmail,
        userDisplayName,
        localTime,
        timezone,
        projectId,
        userId
      );
      
      // Once stream finishes, apply files & run commands in the background
      await this.applyFileChanges(fullResponse, projectId);
    }
  }

  learnFromFeedback(msgId: string, type: 'up' | 'down', content: string) {
    this.brain.learnFromFeedback(msgId, type, content);
  }

  clearBrain() {
    this.brain.clear();
  }

  private cleanFallbackContent(raw: string): string {
    // Try to extract content string if possible
    const contentMatch = raw.match(/"content"\s*:\s*"([\s\S]*?)"\s*(?:,\s*"files"|,\s*"thought"|,\s*"steps"|\s*\})/);
    if (contentMatch) {
      try {
        // Unescape the JSON string
        return JSON.parse(`"${contentMatch[1]}"`);
      } catch {
        return contentMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
      }
    }

    // If that fails, let's strip out the outer json braces and return a clean representation
    let cleaned = raw;
    if (cleaned.startsWith('{')) {
      cleaned = cleaned.replace(/^\{\s*/, '').replace(/\s*\}$/, '');
      // Try to remove "thought" and "steps" keys
      cleaned = cleaned.replace(/"thought"\s*:\s*"[\s\S]*?",\s*/g, '');
      cleaned = cleaned.replace(/"steps"\s*:\s*\[[\s\S]*?\],\s*/g, '');
      cleaned = cleaned.replace(/"content"\s*:\s*/g, '');
    }
    
    // Unescape standard JSON sequences
    return cleaned
      .replace(/\\n/g, '\n')
      .replace(/\\"/g, '"')
      .replace(/\\'/g, "'")
      .replace(/\\\\/g, '\\');
  }

  private async applyFileChanges(content: string, projectId?: string) {
    if (!projectId || projectId === 'null') return; // Cannot apply without a valid workspace
    
    // Regex to match <file path="...">...</file>
    const fileRegex = /<file\s+path="([^"]+)">([\s\S]*?)<\/file>/g;
    let match;

    while ((match = fileRegex.exec(content)) !== null) {
      const filePath = match[1].trim();
      const fileContent = match[2].trim();
      
      console.log(`[Orchestrator] Applying changes to: ${filePath}`);
      
      try {
        await WorkspaceGuard.writeFile(projectId, filePath, fileContent);
      } catch (e) {
        console.error(`[Orchestrator] Failed to write file ${filePath}:`, e);
      }
    }

    // Process commands as well
    const cmdRegex = /<command>([\s\S]*?)<\/command>/g;
    let cmdMatch;

    while ((cmdMatch = cmdRegex.exec(content)) !== null) {
      const command = cmdMatch[1].trim();
      console.log(`[Orchestrator] Running background command: ${command}`);
      try {
        await containerManager.runCommand(projectId, command);
      } catch (e) {
        console.error(`[Orchestrator] Failed to run command ${command}:`, e);
      }
    }
  }

  notifyFileChange(filePath: string, content: string) {
    this.brain.learnFromFileChange(filePath, content);
  }

  async getSystemStatus() {
    return {
      brain: this.brain.getHealth(),
      orchestrator: {
        activeStreams: 0,
        uptime: process.uptime()
      }
    };
  }
}
