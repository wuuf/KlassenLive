import { useEffect, useState } from 'react';
import QR from 'qrcode';

export default function QRCode({ value, className, dark = '#000000', light = '#ffffff' }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QR.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark, light } }).then(setSvg);
  }, [value, dark, light]);
  return <div className={className} aria-label={`QR-Code: ${value}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}
