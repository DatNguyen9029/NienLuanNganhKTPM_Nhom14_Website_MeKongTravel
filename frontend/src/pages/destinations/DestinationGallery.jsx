import { useRef, useState } from 'react'
import { Carousel } from 'antd'
import DestinationImage from './DestinationImage'

export default function DestinationGallery({ destination }) {
  const carouselRef = useRef(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const images = Array.isArray(destination.DD_HINH_ANH_LIST) && destination.DD_HINH_ANH_LIST.length > 0
    ? destination.DD_HINH_ANH_LIST
    : [{ DDHA_MA: 'cover', DDHA_URL: destination.DD_HINH_ANH_URL }]

  return (
    <div className="destination-gallery" aria-label={`Thư viện ảnh ${destination.DD_TEN}`}>
      <Carousel
        ref={carouselRef}
        className="destination-gallery-carousel"
        arrows={images.length > 1}
        draggable
        dots={images.length > 1}
        infinite={false}
        afterChange={setActiveIndex}
      >
        {images.map((image, index) => (
          <div key={image.DDHA_MA || `${image.DDHA_URL}-${index}`}>
            <DestinationImage
              className="destination-detail-image"
              src={image.DDHA_URL}
              alt={`${destination.DD_TEN} - ảnh ${index + 1}`}
            />
          </div>
        ))}
      </Carousel>
      {images.length > 1 && (
        <div className="destination-gallery-thumbnails" aria-label="Chọn ảnh địa điểm">
          {images.map((image, index) => (
            <button
              key={image.DDHA_MA || `${image.DDHA_URL}-thumbnail-${index}`}
              className={`destination-gallery-thumbnail${activeIndex === index ? ' is-active' : ''}`}
              type="button"
              aria-label={`Xem ảnh ${index + 1}`}
              aria-current={activeIndex === index ? 'true' : undefined}
              onClick={() => carouselRef.current?.goTo(index)}
            >
              <img src={image.DDHA_URL || undefined} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
