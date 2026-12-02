import React from 'react';
import { Text, TextProps } from 'react-native';
import { applyBundledFont } from '../utils/customFont';

export const AppText = React.forwardRef<Text, TextProps>(({ style, ...props }, ref) => {
  return (
    <Text
      ref={ref}
      {...props}
      style={applyBundledFont(style)}
    />
  );
});

AppText.displayName = 'AppText';

export default AppText;
