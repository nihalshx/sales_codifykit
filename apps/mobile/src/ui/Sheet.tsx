import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color } from './theme';
import { T } from './T';
import { CircleBtn } from './kit';
import { IconX } from './icons';

/** Bottom sheet used for pickers and lists. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end' }}
      >
        <Pressable
          accessibilityLabel="Close"
          onPress={onClose}
          style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(14,14,16,0.42)' } as never}
        />
        <View
          style={{
            backgroundColor: color.bg,
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            maxHeight: '88%',
            paddingBottom: insets.bottom + 12,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: 18,
              paddingBottom: 8,
            }}
          >
            <T size={20} w={500} accessibilityRole="header">
              {title}
            </T>
            <CircleBtn label="Close" onPress={onClose}>
              <IconX size={16} />
            </CircleBtn>
          </View>
          <ScrollView
            contentContainerStyle={{ padding: 18, paddingTop: 6, gap: 12 }}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
