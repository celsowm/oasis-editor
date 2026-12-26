import type { CommandBus } from "@/core/commands/CommandBus.js";
import type {
  CommandRef,
  ResolvedCommandRef,
} from "@/core/commands/CommandRef.js";
import { resolveCommandRef } from "@/core/commands/CommandRef.js";
import type { Editor } from "@/core/Editor.js";
import type { ToolbarCommandState } from "@/ui/components/Toolbar/schema/items.js";
import type {
  InsertTablePayload,
  SetFontSizePayload,
} from "@/core/commands/publicCommandTypes.js";
function disabledCommandState(): ToolbarCommandState {
  return { isEnabled: false, isActive: false, value: undefined };
}

export function createClientCommands(
  getRuntimeEditor: () => Editor | null,
): CommandBus<ToolbarCommandState> {
  const normalizePayload = (
    command: CommandRef,
    payloadOverride?: unknown,
  ): ResolvedCommandRef => {
    const resolved = resolveCommandRef(command, payloadOverride);
    if (
      resolved.name === "insertTable" &&
      resolved.payload &&
      typeof resolved.payload === "object"
    ) {
      const payload = resolved.payload as InsertTablePayload & {
        cols?: number;
      };
      return {
        ...resolved,
        payload: {
          rows: payload.rows,
          cols: payload.cols ?? payload.columns,
        },
      };
    }
    if (
      resolved.name === "setFontSize" &&
      resolved.payload &&
      typeof resolved.payload === "object"
    ) {
      const payload = resolved.payload as SetFontSizePayload;
      return { ...resolved, payload: payload.size };
    }
    return resolved;
  };

  const commands: CommandBus<ToolbarCommandState> = {
    execute(command: CommandRef, payloadOverride?: unknown): unknown {
      const editor = getRuntimeEditor();
      if (!editor) {
        throw new Error("Oasis editor runtime is not ready.");
      }
      const resolved = normalizePayload(command, payloadOverride);
      return editor.commands.execute(resolved.name, resolved.payload);
    },
    canExecute(command: CommandRef, payloadOverride?: unknown): boolean {
      const editor = getRuntimeEditor();
      if (!editor) return false;
      const resolved = normalizePayload(command, payloadOverride);
      return editor.commands.canExecute(resolved.name, resolved.payload);
    },
    state(command: CommandRef): ToolbarCommandState {
      const editor = getRuntimeEditor();
      if (!editor) return disabledCommandState();
      const resolved = resolveCommandRef(command);
      const registered = editor.commands.get(resolved.name);
      const state = registered?.refresh?.(resolved.payload);
      return {
        isEnabled:
          state?.isEnabled ?? editor.commands.has(resolved.name) ?? false,
        isActive: Boolean(state?.isActive),
        value: state?.value,
      };
    },
  };

  return commands;
}
