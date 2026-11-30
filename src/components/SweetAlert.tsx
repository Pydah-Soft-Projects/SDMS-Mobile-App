import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Animated,
  Dimensions,
  Platform,
  BackHandler,
} from 'react-native';
import {
  LogOut,
  Trash2,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  HelpCircle,
  X,
} from 'lucide-react-native';

export type SweetAlertIcon =
  | 'success'
  | 'error'
  | 'warning'
  | 'info'
  | 'question'
  | 'logout'
  | 'delete';

export interface SweetAlertButton {
  text: string;
  onPress?: () => void;
  style?: 'default' | 'cancel' | 'destructive';
}

export interface SweetAlertOptions {
  title: string;
  message?: string;
  icon?: SweetAlertIcon;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
  onConfirm?: () => void;
  onCancel?: () => void;
  buttons?: SweetAlertButton[];
  cancelable?: boolean;
}

type SweetAlertListener = (options: SweetAlertOptions | null) => void;

class SweetAlertManager {
  private listener: SweetAlertListener | null = null;

  setListener(listener: SweetAlertListener | null) {
    this.listener = listener;
  }

  show(options: SweetAlertOptions) {
    if (this.listener) {
      this.listener(options);
    }
  }

  dismiss() {
    if (this.listener) {
      this.listener(null);
    }
  }

  confirm(options: SweetAlertOptions) {
    this.show({
      confirmText: 'Confirm',
      cancelText: 'Cancel',
      ...options,
    });
  }

  alert(title: string, message?: string, buttons?: SweetAlertButton[]) {
    this.show({
      title,
      message,
      buttons,
    });
  }

  success(title: string, message?: string, onConfirm?: () => void) {
    this.show({
      title,
      message,
      icon: 'success',
      confirmText: 'Awesome',
      onConfirm,
    });
  }

  error(title: string, message?: string, onConfirm?: () => void) {
    this.show({
      title,
      message,
      icon: 'error',
      confirmText: 'Okay',
      isDestructive: true,
      onConfirm,
    });
  }

  warning(title: string, message?: string, onConfirm?: () => void) {
    this.show({
      title,
      message,
      icon: 'warning',
      confirmText: 'Understood',
      onConfirm,
    });
  }

  info(title: string, message?: string, onConfirm?: () => void) {
    this.show({
      title,
      message,
      icon: 'info',
      confirmText: 'Got It',
      onConfirm,
    });
  }
}

export const SweetAlert = new SweetAlertManager();

export const SweetAlertContainer: React.FC = () => {
  const [currentOptions, setCurrentOptions] = useState<SweetAlertOptions | null>(null);
  const [visible, setVisible] = useState(false);

  // Animations
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.88)).current;
  const cardOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    SweetAlert.setListener((options) => {
      if (options) {
        setCurrentOptions(options);
        setVisible(true);
      } else {
        handleDismiss();
      }
    });

    return () => {
      SweetAlert.setListener(null);
    };
  }, []);

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.spring(cardScale, {
          toValue: 1,
          friction: 7,
          tension: 70,
          useNativeDriver: true,
        }),
        Animated.timing(cardOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();

      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        if (currentOptions?.cancelable !== false) {
          handleDismiss();
          return true;
        }
        return false;
      });

      return () => backHandler.remove();
    } else {
      backdropOpacity.setValue(0);
      cardScale.setValue(0.88);
      cardOpacity.setValue(0);
    }
  }, [visible]);

  const handleDismiss = (onComplete?: () => void) => {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 140,
        useNativeDriver: true,
      }),
      Animated.timing(cardScale, {
        toValue: 0.92,
        duration: 140,
        useNativeDriver: true,
      }),
      Animated.timing(cardOpacity, {
        toValue: 0,
        duration: 120,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setVisible(false);
      setCurrentOptions(null);
      if (onComplete) {
        onComplete();
      }
    });
  };

  if (!visible || !currentOptions) {
    return null;
  }

  // Infer icon and styling if not explicitly passed
  let resolvedIcon: SweetAlertIcon = currentOptions.icon || 'info';
  let isDestructive = currentOptions.isDestructive || false;

  const titleLower = (currentOptions.title || '').toLowerCase();
  const messageLower = (currentOptions.message || '').toLowerCase();
  const textCombined = `${titleLower} ${messageLower}`;

  if (!currentOptions.icon) {
    if (textCombined.includes('sign out') || textCombined.includes('log out') || textCombined.includes('logout')) {
      resolvedIcon = 'logout';
      isDestructive = true;
    } else if (textCombined.includes('delete') || textCombined.includes('remove') || textCombined.includes('cancel registration')) {
      resolvedIcon = 'delete';
      isDestructive = true;
    } else if (
      textCombined.includes('success') ||
      textCombined.includes('submitted') ||
      textCombined.includes('recorded') ||
      textCombined.includes('updated') ||
      textCombined.includes('verified') ||
      textCombined.includes('thank you') ||
      textCombined.includes('transferred') ||
      textCombined.includes('registered successfully')
    ) {
      resolvedIcon = 'success';
    } else if (
      textCombined.includes('error') ||
      textCombined.includes('failed') ||
      textCombined.includes('invalid') ||
      textCombined.includes('mismatch') ||
      textCombined.includes('unable') ||
      textCombined.includes('rejected')
    ) {
      resolvedIcon = 'error';
    } else if (
      textCombined.includes('warning') ||
      textCombined.includes('required') ||
      textCombined.includes('reopen') ||
      textCombined.includes('re-raise') ||
      textCombined.includes('notice') ||
      textCombined.includes('choose')
    ) {
      resolvedIcon = 'warning';
    } else if (textCombined.includes('are you sure') || textCombined.includes('confirm')) {
      resolvedIcon = 'question';
    }
  }

  // Configure Badge appearance based on resolved icon
  const getBadgeConfig = () => {
    switch (resolvedIcon) {
      case 'logout':
        return {
          bg: '#FEF2F2',
          border: '#FECACA',
          iconColor: '#DC2626',
          icon: <LogOut size={26} color="#DC2626" />,
          accentColor: '#DC2626',
        };
      case 'delete':
        return {
          bg: '#FEF2F2',
          border: '#FECACA',
          iconColor: '#DC2626',
          icon: <Trash2 size={26} color="#DC2626" />,
          accentColor: '#DC2626',
        };
      case 'success':
        return {
          bg: '#ECFDF5',
          border: '#A7F3D0',
          iconColor: '#059669',
          icon: <CheckCircle2 size={28} color="#059669" />,
          accentColor: '#059669',
        };
      case 'error':
        return {
          bg: '#FEF2F2',
          border: '#FECACA',
          iconColor: '#DC2626',
          icon: <AlertCircle size={28} color="#DC2626" />,
          accentColor: '#DC2626',
        };
      case 'warning':
        return {
          bg: '#FFFBEB',
          border: '#FDE68A',
          iconColor: '#D97706',
          icon: <AlertTriangle size={28} color="#D97706" />,
          accentColor: '#D97706',
        };
      case 'question':
        return {
          bg: '#EEF2FF',
          border: '#C7D2FE',
          iconColor: '#4F46E5',
          icon: <HelpCircle size={28} color="#4F46E5" />,
          accentColor: '#4F46E5',
        };
      case 'info':
      default:
        return {
          bg: '#EFF6FF',
          border: '#BFDBFE',
          iconColor: '#0047BA',
          icon: <Info size={28} color="#0047BA" />,
          accentColor: '#0047BA',
        };
    }
  };

  const badgeConfig = getBadgeConfig();

  // Resolve buttons
  let resolvedButtons: SweetAlertButton[] = [];

  if (currentOptions.buttons && currentOptions.buttons.length > 0) {
    resolvedButtons = currentOptions.buttons;
  } else if (currentOptions.confirmText && currentOptions.cancelText) {
    resolvedButtons = [
      {
        text: currentOptions.cancelText,
        style: 'cancel',
        onPress: currentOptions.onCancel,
      },
      {
        text: currentOptions.confirmText,
        style: isDestructive ? 'destructive' : 'default',
        onPress: currentOptions.onConfirm,
      },
    ];
  } else if (currentOptions.onConfirm && currentOptions.cancelText) {
    resolvedButtons = [
      {
        text: currentOptions.cancelText,
        style: 'cancel',
        onPress: currentOptions.onCancel,
      },
      {
        text: currentOptions.confirmText || 'Confirm',
        style: isDestructive ? 'destructive' : 'default',
        onPress: currentOptions.onConfirm,
      },
    ];
  } else {
    // Single acknowledge button
    resolvedButtons = [
      {
        text: currentOptions.confirmText || 'Got It',
        style: isDestructive ? 'destructive' : 'default',
        onPress: currentOptions.onConfirm,
      },
    ];
  }

  const isTwoButtons = resolvedButtons.length === 2;

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => {
        if (currentOptions.cancelable !== false) {
          handleDismiss();
        }
      }}
    >
      <View style={styles.overlay}>
        {/* Animated Dim Backdrop */}
        <Animated.View
          style={[
            styles.backdrop,
            {
              opacity: backdropOpacity,
            },
          ]}
        >
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => {
              if (currentOptions.cancelable !== false) {
                handleDismiss();
              }
            }}
          />
        </Animated.View>

        {/* Minimal Sweet Alert Card */}
        <Animated.View
          style={[
            styles.card,
            {
              opacity: cardOpacity,
              transform: [{ scale: cardScale }],
            },
          ]}
        >
          {/* Sweet Icon Ring Badge */}
          <View style={styles.badgeOuterRing}>
            <View
              style={[
                styles.badgeInnerCircle,
                {
                  backgroundColor: badgeConfig.bg,
                  borderColor: badgeConfig.border,
                },
              ]}
            >
              {badgeConfig.icon}
            </View>
          </View>

          {/* Title */}
          <Text style={styles.title} numberOfLines={2}>
            {currentOptions.title}
          </Text>

          {/* Message (Optional) */}
          {currentOptions.message ? (
            <Text style={styles.message}>{currentOptions.message}</Text>
          ) : null}

          {/* Action Buttons */}
          <View style={[styles.buttonsContainer, isTwoButtons && styles.twoButtonsRow]}>
            {resolvedButtons.map((btn, index) => {
              const isCancel = btn.style === 'cancel';
              const isDestruct = btn.style === 'destructive' || (isDestructive && !isCancel);

              let btnBgColor = '#0047BA';
              let textColor = '#FFFFFF';

              if (isCancel) {
                btnBgColor = '#F1F5F9';
                textColor = '#475569';
              } else if (isDestruct) {
                btnBgColor = '#DC2626';
                textColor = '#FFFFFF';
              } else if (resolvedIcon === 'success' && !isTwoButtons) {
                btnBgColor = '#059669';
                textColor = '#FFFFFF';
              }

              return (
                <TouchableOpacity
                  key={`${btn.text}-${index}`}
                  style={[
                    styles.button,
                    isTwoButtons ? styles.halfButton : styles.fullButton,
                    { backgroundColor: btnBgColor },
                    !isCancel && {
                      shadowColor: btnBgColor,
                      shadowOffset: { width: 0, height: 3 },
                      shadowOpacity: 0.25,
                      shadowRadius: 5,
                      elevation: 3,
                    },
                  ]}
                  activeOpacity={0.85}
                  onPress={() => {
                    handleDismiss(() => {
                      if (btn.onPress) {
                        btn.onPress();
                      }
                    });
                  }}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      { color: textColor },
                      isCancel ? styles.cancelButtonText : styles.confirmButtonText,
                    ]}
                    numberOfLines={1}
                  >
                    {btn.text}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

const { width } = Dimensions.get('window');
const CARD_WIDTH = Math.min(width * 0.86, 340);

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
  },
  card: {
    width: CARD_WIDTH,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.85)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.18,
    shadowRadius: 26,
    elevation: 16,
  },
  badgeOuterRing: {
    marginBottom: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeInnerCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 6,
    paddingHorizontal: 6,
  },
  message: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  buttonsContainer: {
    width: '100%',
    marginTop: 4,
  },
  twoButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  button: {
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullButton: {
    width: '100%',
  },
  halfButton: {
    flex: 1,
  },
  buttonText: {
    fontSize: 13.5,
    textAlign: 'center',
  },
  confirmButtonText: {
    fontWeight: '800',
  },
  cancelButtonText: {
    fontWeight: '700',
  },
});

export default SweetAlert;
