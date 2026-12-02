import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Pressable,
  Dimensions,
} from 'react-native';
import { Languages, ChevronDown, Check } from 'lucide-react-native';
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
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [anchorPos, setAnchorPos] = useState({ top: 90, right: 20 });
  const triggerRef = useRef<View>(null);

  const selectedLabel =
    LANGUAGE_OPTIONS.find((opt) => opt.code === language)?.label || 'English';

  const handleOpen = () => {
    if (triggerRef.current) {
      triggerRef.current.measureInWindow((x, y, width, height) => {
        const screenWidth = Dimensions.get('window').width;
        setAnchorPos({
          top: y + height + 6,
          right: Math.max(16, screenWidth - (x + width)),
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
          style={styles.triggerBtn}
          onPress={handleOpen}
          activeOpacity={0.85}
        >
          <Languages size={15} color="#1E3A8A" />
          <Text style={styles.triggerText}>{selectedLabel}</Text>
          <ChevronDown size={14} color="#1E3A8A" />
        </TouchableOpacity>
      </View>

      <Modal
        visible={dropdownOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDropdownOpen(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setDropdownOpen(false)}
        >
          <View
            style={[
              styles.dropdownMenu,
              { top: anchorPos.top, right: anchorPos.right },
            ]}
          >
            {LANGUAGE_OPTIONS.map((option, idx) => {
              const isSelected = language === option.code;
              return (
                <TouchableOpacity
                  key={option.code}
                  style={[
                    styles.dropdownItem,
                    idx > 0 && styles.dropdownItemBorder,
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
                  >
                    {option.label}
                  </Text>
                  {isSelected && <Check size={15} color="#1E3A8A" />}
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  triggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(203, 213, 225, 0.95)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  triggerText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
  },
  dropdownMenu: {
    position: 'absolute',
    minWidth: 138,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 4,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 8,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  dropdownItemBorder: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  dropdownItemActive: {
    backgroundColor: '#EFF6FF',
  },
  dropdownItemText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#334155',
  },
  dropdownItemTextActive: {
    color: '#1E3A8A',
    fontWeight: '700',
  },
});

export default AuthLanguageSelector;
