import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Languages } from 'lucide-react-native';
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
  return (
    <View style={styles.container}>
      <View style={styles.iconWrap}>
        <Languages size={14} color="#1E3A8A" />
      </View>
      {LANGUAGE_OPTIONS.map((option) => {
        const isActive = language === option.code;
        return (
          <TouchableOpacity
            key={option.code}
            style={[styles.optionBtn, isActive && styles.optionBtnActive]}
            onPress={() => onSelectLanguage(option.code)}
            activeOpacity={0.8}
          >
            <Text style={[styles.optionText, isActive && styles.optionTextActive]}>
              {option.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 20,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(203, 213, 225, 0.9)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  iconWrap: {
    paddingLeft: 8,
    paddingRight: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  optionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  optionBtnActive: {
    backgroundColor: '#1E3A8A',
  },
  optionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  optionTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});

export default AuthLanguageSelector;
