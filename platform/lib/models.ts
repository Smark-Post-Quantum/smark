// Chat models offered on /chat: free models, all on NVIDIA's free API (lib/hosts.ts,
// "nvidia:" upstreams, NVIDIA_API_KEY). Pure data, safe to import on client and server.
// No paid models, no balance: every model here runs on the per-browser free trial (lib/trial.ts).

export type Model = {
  id: string;
  name: string;
  maker: string;
  upstream: string; // provider model id, server use only
  context?: number;
  vision?: boolean;
};

export const MODELS: Model[] = [
  { id: "minimax-m3.1-flash", name: "MiniMax M3.1 Flash", maker: "MiniMax", upstream: "nvidia:minimaxai/minimax-m3.1-flash", context: 200000 },
  { id: "nemotron-3.5-lightning", name: "Nemotron 3.5 Lightning", maker: "NVIDIA", upstream: "nvidia:nvidia/nemotron-3.5-lightning-30b-a3b", context: 128000 },
  { id: "nemotron-3-nano-omni", name: "Nemotron 3 Nano Omni", maker: "NVIDIA", upstream: "nvidia:nvidia/nemotron-3-nano-omni-30b-a3b-reasoning", context: 128000 },
  { id: "nemotron-3-ultra", name: "Nemotron 3 Ultra", maker: "NVIDIA", upstream: "nvidia:nvidia/nemotron-3-ultra-550b-a55b", context: 128000 },
  { id: "nemotron-3.5-super-vl", name: "Nemotron 3.5 Super VL", maker: "NVIDIA", upstream: "nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b", context: 128000, vision: true },
  { id: "step-5-preview", name: "Step 5 Preview", maker: "StepFun", upstream: "nvidia:stepfun-ai/step-5-preview", context: 64000 },
  { id: "qwen4-35b", name: "Qwen4 35B", maker: "Qwen", upstream: "nvidia:qwen/qwen4-35b-a3b", context: 128000 },
  { id: "laguna-xs-2.1", name: "Laguna XS 2.1", maker: "Poolside", upstream: "nvidia:poolside/laguna-xs-2.1", context: 128000 },
  { id: "inkling-2-mini", name: "Inkling 2 Mini", maker: "Thinking Machines", upstream: "nvidia:thinkingmachines/inkling-2-mini", context: 128000 },
  { id: "inkling-2-small", name: "Inkling 2 Small", maker: "Thinking Machines", upstream: "nvidia:thinkingmachines/inkling-2-small", context: 128000 },
];

export const DEFAULT_CHAT = "minimax-m3.1-flash";
export const getModel = (id: string) => MODELS.find((m) => m.id === id);
/** What the browser may see of a model (never the upstream id). */
export const publicModel = ({ id, name, maker, context, vision }: Model) => ({ id, name, maker, context: context ?? null, vision: !!vision });
export type PublicModel = ReturnType<typeof publicModel>;
