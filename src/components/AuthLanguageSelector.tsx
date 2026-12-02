import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import { Languages, ChevronDown, Check } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthLanguage } from '../utils/loginLanguage';

interface AuthLanguageSelectorProps {
  language: AuthLanguage;
  onSelectLanguage: (lang: AuthLanguage) => void;
}

const LANGUAGE_OPTIONS: { code: AuthLanguage; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'te', label: 'తెలుగు' },
];

export const AuthLanguageSelector: React.FC<AuthLanguageSelectorProps> = ({
  language,
  onSelectLanguage,
}) => {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isCompactScreen = screenWidth < 375;

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [anchorPos, setAnchorPos] = useState({
    top: Math.max(insets.top, 20) + 50,
    right: 16,
  });
  const triggerRef = useRef<View>(null);

  const selectedLabel =
    LANGUAGE_OPTIONS.find((opt) => opt.code === language)?.label || 'English';

  const menuWidth = Math.min(Math.max(108, Math.round(screenWidth * 0.28)), 122);
  const estimatedMenuHeight = 72;

  const handleOpen = () => {
    if (triggerRef.current) {
      triggerRef.current.measureInWindow((x, y, width, height) => {
        const effectiveY = y < insets.top ? y + insets.top : y;
        const rawTop = effectiveY + height + 6;
        const maxTop = Math.max(insets.top + 16, screenHeight - estimatedMenuHeight - insets.bottom - 16);
        const clampedTop = Math.min(Math.max(rawTop, insets.top + 8), maxTop);

        const rawRight = screenWidth - (x + width);
        const maxRight = Math.max(16, screenWidth - menuWidth - 16);
        const clampedRight = Math.min(Math.max(16, rawRight), maxRight);

        setAnchorPos({
          top: clampedTop,
          right: clampedRight,
        });
        setDropdownOpen(true);
      });
    } else {
      setDropdownOpen(true);
    }
  };

  return (
    <>
      <View ref={triggerRef} collapsable={false}>
        <TouchableOpacity
          style={[
            styles.triggerBtn,
            isCompactScreen && styles.triggerBtnCompact,
          ]}
          onPress={handleOpen}
          activeOpacity={0.85}
        >
          <Languages size={isCompactScreen ? 13 : 14} color="#1E3A8A" />
          <Text
            style={[
              styles.triggerText,
              isCompactScreen && styles.triggerTextCompact,
            ]}
            numberOfLines={1}
          >
            {selectedLabel}
          </Text>
          <ChevronDown size={isCompactScreen ? 12 : 13} color="#1E3A8A" />
        </TouchableOpacity>
      </View>

      <Modal
        visible={dropdownOpen}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setDropdownOpen(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setDropdownOpen(false)}
        >
          <Pressable
            onPress={() => {}}
            style={[
              styles.dropdownMenu,
              {
                top: anchorPos.top,
                right: anchorPos.right,
                width: menuWidth,
              },
            ]}
          >
            {LANGUAGE_OPTIONS.map((option) => {
              const isSelected = language === option.code;
              return (
                <TouchableOpacity
                  key={option.code}
                  style={[
                    styles.dropdownItem,
                    isSelected && styles.dropdownItemActive,
                  ]}
                  onPress={() => {
                    onSelectLanguage(option.code);
                    setDropdownOpen(false);
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.dropdownItemText,
                      isSelected && styles.dropdownItemTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {option.label}
                  </Text>
                  {isSelected && <Check size={12} color="#1E3A8A" />}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  triggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(203, 213, 225, 0.95)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  triggerBtnCompact: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    gap: 4,
  },
  triggerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  triggerTextCompact: {
    fontSize: 11.5,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.10)',
  },
  dropdownMenu: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 3,
    gap: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 8,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  dropdownItemActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  dropdownItemText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  dropdownItemTextActive: {
    color: '#1E3A8A',
    fontWeight: '700',
  },
});

export default AuthLanguageSelector;
