import React, { useMemo } from 'react';
import Svg, { Rect, Path } from 'react-native-svg';
// @ts-ignore - vendored pure-JS qr.js (MIT)
import QRCode from '../utils/qr/lib/QRCode';
// @ts-ignore - vendored pure-JS qr.js (MIT)
import ErrorCorrectLevel from '../utils/qr/lib/ErrorCorrectLevel';

interface QrCodeSvgProps {
  value: string;
  size: number;
  color?: string;
  backgroundColor?: string;
  quietZone?: number;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size,
  color = '#0B1E36',
  backgroundColor = '#FFFFFF',
  quietZone = 2,
}) => {
  const { pathD, moduleCount } = useMemo(() => {
    const safeVal = String(value || 'https://sdms.pydah.edu.in');
    const qr: any = new QRCode(-1, ErrorCorrectLevel.M);
    qr.addData(safeVal);
    qr.make();

    const count = qr.getModuleCount();
    const parts: string[] = [];
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          const x = c + quietZone;
          const y = r + quietZone;
          parts.push(`M${x},${y}h1v1h-1z`);
        }
      }
    }
    return { pathD: parts.join(''), moduleCount: count + quietZone * 2 };
  }, [value, quietZone]);

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${moduleCount} ${moduleCount}`}>
      <Rect width={moduleCount} height={moduleCount} fill={backgroundColor} />
      <Path d={pathD} fill={color} />
    </Svg>
  );
};

export default QrCodeSvg;
