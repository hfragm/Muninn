import { ask } from "@/components/Dialog"

/**
 * A destructive yes/no question, in the app's own dialog (never Android's
 * grey alert). Resolves true only on the destructive choice.
 */
export function confirmDestructive(title: string, message: string, action = "Supprimer"): Promise<boolean> {
  return ask(title, message, [
    { key: "cancel", label: "Annuler", kind: "cancel" },
    { key: "ok", label: action, kind: "destructive" },
  ]).then((k) => k === "ok")
}
