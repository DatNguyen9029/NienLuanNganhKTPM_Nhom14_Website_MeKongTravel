import { getAddressLines } from './destination-utils'
import './DestinationAddress.css'

// Hai dòng địa chỉ: cũ (trước 1/7/2025) và mới (sau sắp xếp đơn vị hành chính).
export default function DestinationAddress({ oldAddress, newAddress, className = '' }) {
  return (
    <dl className={['destination-address', className].filter(Boolean).join(' ')}>
      {getAddressLines(oldAddress, newAddress).map((line) => (
        <div key={line.key} className={`destination-address-line destination-address-${line.key}`}>
          <dt>{line.label}:</dt>
          <dd>{line.value}</dd>
        </div>
      ))}
    </dl>
  )
}
