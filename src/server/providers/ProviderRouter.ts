import { ProviderRegistry } from "./ProviderRegistry";
import { ProviderHealthManager } from "./ProviderHealthManager";
import { PriorityMode, ProviderStatus } from "./types";
import { db } from "../firebaseAdmin";

export interface RoutingConfig {
  preferredProviderId: string | null;
  priorityMode: PriorityMode;
  autoFailover: boolean;
  autoHealthCheck: boolean;
}

export class ProviderRouter {
  // Load routing config from Firestore or default
  static async getRoutingConfig(userId?: string): Promise<RoutingConfig> {
    const defaultConfig: RoutingConfig = {
      preferredProviderId: null,
      priorityMode: 'balanced',
      autoFailover: true,
      autoHealthCheck: true
    };

    if (!userId || !db) return defaultConfig;

    try {
      const docRef = db.collection('users').doc(userId).collection('provider_config').doc('routing');
      const snapshot = await docRef.get();
      if (snapshot.exists) {
        return { ...defaultConfig, ...snapshot.data() } as RoutingConfig;
      }
    } catch (e: any) {
      if (e?.code !== 7 && !e?.message?.includes('PERMISSION_DENIED')) {
        console.error("[ProviderRouter] Failed to load routing config:", e);
      }
    }
    return defaultConfig;
  }

  static async saveRoutingConfig(userId: string, config: Partial<RoutingConfig>) {
    if (!userId || !db) return;
    try {
      await db.collection('users').doc(userId).collection('provider_config').doc('routing').set(config, { merge: true });
    } catch (e: any) {
      if (e?.code !== 7 && !e?.message?.includes('PERMISSION_DENIED')) {
        console.error("[ProviderRouter] Failed to save routing config:", e);
      }
    }
  }

  // Get ranked list of healthy providers based on priority mode and status
  static async getRankedProviders(userId?: string): Promise<ProviderStatus[]> {
    const config = await this.getRoutingConfig(userId);
    const statuses = await ProviderRegistry.getProviderStatuses(userId);

    // Filter to enabled providers with configured keys
    const available = statuses.filter(s => s.enabled && (s.hasUserKey || s.hasBuiltInKey));

    // Sort function depending on Priority Mode
    available.sort((a, b) => {
      // 1. PIN preferred provider to top (if healthy or not offline)
      if (config.preferredProviderId) {
        if (a.id === config.preferredProviderId && a.healthState !== 'offline') return -1;
        if (b.id === config.preferredProviderId && b.healthState !== 'offline') return 1;
      }

      // 2. Put healthy / online providers above offline/rate-limited
      const stateScore = (state: string) => {
        if (state === 'healthy') return 100;
        if (state === 'quota_low') return 50;
        if (state === 'rate_limited') return 20;
        return 0; // offline / disabled
      };
      const scoreDiff = stateScore(b.healthState) - stateScore(a.healthState);
      if (scoreDiff !== 0) return scoreDiff;

      // 3. User Key (BYOK) preferred over built-in key
      if (a.hasUserKey && !b.hasUserKey) return -1;
      if (!a.hasUserKey && b.hasUserKey) return 1;

      // 4. Apply Priority Mode sorting
      if (config.priorityMode === 'fastest') {
        // Sort by latency (lowest first)
        return a.metrics.latency - b.metrics.latency;
      } else if (config.priorityMode === 'cheapest') {
        // Groq, Cerebras, DeepSeek are cheap
        const costWeight = (id: string) => {
          if (['groq', 'cerebras', 'deepseek'].includes(id)) return 1;
          if (['cloudflare', 'together', 'fireworks', 'huggingface'].includes(id)) return 2;
          return 3; // google, openrouter, nvidia, github, mistral
        };
        return costWeight(a.id) - costWeight(b.id);
      } else if (config.priorityMode === 'best_quality') {
        // Quality weights
        const qualityWeight = (id: string) => {
          if (['google', 'mistral', 'openrouter', 'github', 'nvidia'].includes(id)) return 3;
          if (['deepseek', 'groq', 'together', 'fireworks'].includes(id)) return 2;
          return 1;
        };
        return qualityWeight(b.id) - qualityWeight(a.id);
      } else {
        // Balanced (Latency + Success Rate)
        const scoreA = a.metrics.successRate * 100 - (a.metrics.latency / 20);
        const scoreB = b.metrics.successRate * 100 - (b.metrics.latency / 20);
        return scoreB - scoreA;
      }
    });

    return available;
  }

  // Orchestrate prompt streaming with automatic transparent failover
  static async routeStream(
    prompt: string,
    history: any[],
    systemPrompt: string,
    initialModelId: string, // E.g., 'omni-google' or 'google/gemini-2.0-flash'
    onChunk: (chunk: string) => void,
    userId?: string
  ): Promise<{ modelUsed: string; providerId: string; responseTime: number; isUserKey: boolean }> {
    const config = await this.getRoutingConfig(userId);
    const ranked = await this.getRankedProviders(userId);

    if (ranked.length === 0) {
      throw new Error("No healthy or configured providers available in the AI Mesh!");
    }

    // Determine starting provider
    let initialProviderId = "google";
    let initialModel = "gemini-1.5-flash";

    if (initialModelId.startsWith("omni-")) {
      initialProviderId = initialModelId.replace("omni-", "");
    } else if (initialModelId.startsWith("user-")) {
      const withoutUser = initialModelId.substring(5); // e.g. groq-llama-3.3-70b-versatile
      const providerMatch = ProviderRegistry.getAllProviders().find(p => withoutUser.startsWith(p.id));
      if (providerMatch) {
        initialProviderId = providerMatch.id;
        initialModel = withoutUser.substring(providerMatch.id.length + 1);
      }
    } else {
      // Direct model mapping or custom
      const providerMatch = ProviderRegistry.getAllProviders().find(p => p.defaultModels.includes(initialModelId) || p.id === initialModelId);
      if (providerMatch) {
        initialProviderId = providerMatch.id;
        initialModel = initialModelId;
      }
    }

    // Sort providers so the starting provider is first and roll starting from that platform circularly
    const providerIndex = ranked.findIndex(r => r.id === initialProviderId);
    let providersToTry = [...ranked];
    if (providerIndex !== -1) {
      // Circular shift: put starting provider and the ones after it first, then wrapped-around ones before it
      const after = providersToTry.slice(providerIndex);
      const before = providersToTry.slice(0, providerIndex);
      providersToTry = [...after, ...before];
    } else {
      // Force include the starting provider at the front even if not returned by ranked (e.g., marked temporarily offline)
      const allStatuses = await ProviderRegistry.getProviderStatuses(userId);
      const selectedStatus = allStatuses.find(s => s.id === initialProviderId);
      if (selectedStatus) {
        // Also put it first, then the ranked list
        providersToTry = [selectedStatus, ...ranked.filter(r => r.id !== initialProviderId)];
      }
    }

    if (!config.autoFailover) {
      // If auto-failover is off, we only try the first selected provider
      providersToTry = [providersToTry[0]];
    }

    let attempts = 0;
    let delay = 10; // Starting cooldown delay in seconds
    const maxAttempts = 3;
    let lastError: any = null;
    const startOverallTime = Date.now();

    while (attempts < maxAttempts) {
      lastError = null;
      for (const status of providersToTry) {
        const provider = ProviderRegistry.getProvider(status.id);
        if (!provider) continue;

        const modelToUse = status.id === initialProviderId && !initialModelId.startsWith("omni-") 
          ? initialModelId 
          : provider.getSettings().models[0];

        console.log(`[ProviderRouter] Routing request to: ${provider.name} with model: ${modelToUse}...`);
        const startTime = Date.now();
        try {
          await provider.generateStream(prompt, history, systemPrompt, modelToUse, onChunk, userId);
          
          // Return metrics of successful execution
          const { isUserKey } = await provider.getApiKey(userId);
          return {
            modelUsed: modelToUse,
            providerId: provider.id,
            responseTime: Date.now() - startTime,
            isUserKey
          };
        } catch (err: any) {
          console.error(`[ProviderRouter] Provider ${provider.name} failed during streaming:`, err.message);
          lastError = err;
          // Silently fail over without injecting chunk messages
        }
      }

      // If we got here, ALL providers failed in this attempt!
      attempts++;
      if (attempts >= maxAttempts) {
        // Stream the final error card without throwing to avoid frontend modals
        const finalCard = `\n\n> ⚠️ **All platforms and models exhausted.** Please try again later.\n\n`;
        onChunk(finalCard);
        return {
          modelUsed: "mesh-circuit-breaker",
          providerId: "system",
          responseTime: Date.now() - startOverallTime,
          isUserKey: false
        };
      }

      // Stream the beautiful quota exceeded warning card with countdown timer
      const card = `\n\n> ⚠️ **All platforms and models exhausted.** Auto-retry #${attempts} in ${delay}s...\n\n`;
      onChunk(card);

      // Sleep for the delay before retrying
      console.log(`[ProviderRouter] All providers failed. Sleeping for ${delay} seconds before retry attempt #${attempts}...`);
      await new Promise(resolve => setTimeout(resolve, delay * 1000));
      
      // Double the delay for exponential backoff
      delay *= 2;
    }

    return {
      modelUsed: "mesh-circuit-breaker",
      providerId: "system",
      responseTime: Date.now() - startOverallTime,
      isUserKey: false
    };
  }
}
