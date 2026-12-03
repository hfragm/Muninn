import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from "react-native"
import { Text } from "@/components/Text"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { usePrefs } from "@/lib/prefs"
import { alpha } from "@/lib/theme"

/**
 * A bottom sheet with Annuler / title / action, like the add sheet. Tapping
 * the dimmed area or pressing back cancels.
 */
export function Sheet({
  visible,
  title,
  action,
  actionDisabled,
  onAction,
  onClose,
  children,
}: {
  visible: boolean
  title: string
  action: string
  actionDisabled?: boolean
  onAction: () => void
  onClose: () => void
  children: React.ReactNode
}) {
  const { palette } = usePrefs()
  const insets = useSafeAreaInsets()
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      // BACK with the keyboard up only puts the keyboard away: closing the
      // sheet there lost what was being typed.
      onRequestClose={() => (Keyboard.isVisible() ? Keyboard.dismiss() : onClose())}
      statusBarTranslucent
    >
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <Pressable onPress={onClose} accessibilityLabel="Fermer" style={{ flex: 1, backgroundColor: "rgba(20,21,15,0.45)" }} />
        <View style={{ backgroundColor: palette.paper, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 8, paddingBottom: insets.bottom + 20, maxHeight: "88%" }}>
          <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: palette.muted, alignSelf: "center", marginBottom: 12 }} />
          {/* Equal sides, so the title stays centred whatever the action's width (or none). */}
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 18, marginBottom: 14 }}>
            <View style={{ flex: 1, alignItems: "flex-start" }}>
              <Text onPress={onClose} style={{ fontSize: 15, color: alpha(palette.ink, 0.5) }}>
                Annuler
              </Text>
            </View>
            <Text numberOfLines={1} style={{ flexShrink: 1, fontWeight: "650" as never, fontSize: 16, color: palette.ink, textAlign: "center" }}>{title}</Text>
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <Text
                onPress={actionDisabled ? undefined : onAction}
                accessibilityRole="button"
                accessibilityState={{ disabled: !!actionDisabled }}
                style={{ fontSize: 15, fontWeight: "600", color: actionDisabled ? alpha(palette.teal, 0.35) : palette.teal }}
              >
                {action}
              </Text>
            </View>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 18, gap: 4 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
