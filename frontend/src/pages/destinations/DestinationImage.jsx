import { useState } from 'react'
import placeholder from '../../assets/destination-placeholder.svg'

// Ảnh tỷ lệ 4:3, lazy-load; thiếu URL hoặc ảnh lỗi thì dùng ảnh mặc định.
export default function DestinationImage({ src, alt, className = '' }) {
  const [failedSrc, setFailedSrc] = useState(null)
  const usePlaceholder = !src || failedSrc === src

  return (
    <div className={`destination-image ${className}`.trim()}>
      <img
        src={usePlaceholder ? placeholder : src}
        alt={usePlaceholder ? `${alt} (chưa có ảnh)` : alt}
        loading="lazy"
        decoding="async"
        onError={() => setFailedSrc(src)}
      />
    </div>
  )
}
