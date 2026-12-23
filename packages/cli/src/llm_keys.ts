// SPDX-License-Identifier: MIT
/**
 * The LLM providers' API keys in the environment, for a command without an instance, and what
 * a provider's refusal means for the command.
 */
import type { LlmProviderName } from "@quaso/core";
import type { ProviderError } from "@quaso/service";
import { CliError, EXIT } from "./errors.ts";
import type { Env } from "./output.ts";

export interface ProviderKey {
  provider: LlmProviderName;
  key: string;
}

const PROVIDERS = {
  gemini: {
    label: "Gemini",
    variable: "GEMINI_API_KEY",
    keysPage: "https://aistudio.google.com/apikey",
  },
  anthropic: {
    label: "Claude",
    variable: "ANTHROPIC_API_KEY",
    keysPage: "https://platform.claude.com/settings/keys",
  },
} as const;

/** The provider keys in the environment; at least one, or an error that says how to set one. */
export function llmKeys(env: Env): ProviderKey[] {
  const keys = (["gemini", "anthropic"] as const).flatMap((provider) => {
    const key = env[PROVIDERS[provider].variable]?.trim();
    return key ? [{ provider, key }] : [];
  });
  if (keys.length > 0) return keys;
  throw new CliError(
    EXIT.auth,
    "No LLM API key: GEMINI_API_KEY and ANTHROPIC_API_KEY aren't set.",
    {
      code: "missing_key",
      hint:
        `Create a key at ${PROVIDERS.gemini.keysPage} or ${PROVIDERS.anthropic.keysPage}, and ` +
        "set its variable. To use a Quaso instance instead, set QUASO_HOSTNAME and QUASO_API_KEY.",
    },
  );
}

/** Refuses a model whose provider has no key, before anything is sent. */
export function requireModelKey(model: string, keys: readonly ProviderKey[]): void {
  const provider = providerOf(model);
  if (keys.some((entry) => entry.provider === provider)) return;
  const { variable, keysPage } = PROVIDERS[provider];
  throw new CliError(EXIT.auth, `The model ${model} needs ${variable}, which isn't set.`, {
    code: "missing_key",
    hint:
      `Create a key at ${keysPage}, or choose another model: --model, or settings.llm.model in ` +
      "quaso.config.json.",
  });
}

/** The command's error when the provider refuses the work or doesn't answer. */
export function providerFailure(error: ProviderError, model: string): CliError {
  const { label, variable, keysPage } = PROVIDERS[providerOf(model)];
  switch (error.kind) {
    case "auth":
      return new CliError(EXIT.auth, `${label} refused the key in ${variable}: ${error.message}`, {
        code: "refused_key",
        hint: `Create a key at ${keysPage}.`,
      });
    case "invalid_request":
      return new CliError(EXIT.usage, `${label} refused the request: ${error.message}`, {
        code: "refused_request",
        hint:
          `Check the model, ${model}: it comes from --model, or settings.llm.model in ` +
          "quaso.config.json.",
      });
    default: {
      const problem = error.kind === "rate_limited" ? "takes no more requests" : "doesn't answer";
      return new CliError(EXIT.network, `${label} ${problem}: ${error.message}`, {
        code: "provider_unavailable",
        hint: "Run quaso translate again later: it translates only what is missing.",
      });
    }
  }
}

/** The service sends a model to the same provider. */
function providerOf(model: string): LlmProviderName {
  return model.startsWith("claude-") ? "anthropic" : "gemini";
}
