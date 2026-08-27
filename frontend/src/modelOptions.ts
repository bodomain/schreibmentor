import type { ModelOption, OpenCodeModel } from "./types";

export const DEFAULT_MODEL: OpenCodeModel = "openai/gpt-4.1-nano";

export const modelOptions: ModelOption[] = [
  { displayName: "GPT-4.1 nano", id: "openai/gpt-4.1-nano" },
  { displayName: "GLM-5.2", id: "opencode-go/glm-5.2" },
  { displayName: "GLM-5.1", id: "opencode-go/glm-5.1" },
  { displayName: "Kimi K2.7 Code", id: "opencode-go/kimi-k2.7-code" },
  { displayName: "Kimi K2.6", id: "opencode-go/kimi-k2.6" },
  { displayName: "MiMo-V2.5", id: "opencode-go/mimo-v2.5" },
  { displayName: "MiMo-V2.5-Pro", id: "opencode-go/mimo-v2.5-pro" },
  { displayName: "MiniMax M3", id: "opencode-go/minimax-m3" },
  { displayName: "MiniMax M2.7", id: "opencode-go/minimax-m2.7" },
  { displayName: "Qwen3.7 Max", id: "opencode-go/qwen3.7-max" },
  { displayName: "Qwen3.7 Plus", id: "opencode-go/qwen3.7-plus" },
  { displayName: "Qwen3.6 Plus", id: "opencode-go/qwen3.6-plus" },
  { displayName: "DeepSeek V4 Pro", id: "opencode-go/deepseek-v4-pro" },
  { displayName: "DeepSeek V4 Flash", id: "opencode-go/deepseek-v4-flash" },
];
