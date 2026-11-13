import { useCallback, useEffect, useMemo } from 'react'
import { Button, Card, Input, Pagination, Select, Spin } from 'antd'
import { SearchOutlined } from '@ant-design/icons'
import { useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingState } from '../../components/AsyncState'
import { fetchDestinations } from '../../lib/destination-api'
import DestinationCard from './DestinationCard'
import Reveal from '../../components/Reveal'
import useAsyncData from './useAsyncData'
import useDestinationLookups from './useDestinationLookups'
import {
  KEYWORD_MAX_LENGTH,
  PUBLIC_PAGE_SIZE,
  SORT_OPTIONS,
  getDestinationErrorMessage,
  getEmptyMessage,
  readDestinationFilters,
  toListQuery,
  toSearchParams,
} from './destination-utils'
import './Destinations.css'

// UC-05 + UC-06: danh sách, tìm kiếm, lọc, sắp xếp và phân trang địa điểm.
export default function DestinationListPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const searchKey = searchParams.toString()
  const filters = useMemo(() => readDestinationFilters(new URLSearchParams(searchKey)), [searchKey])
  const lookups = useDestinationLookups()
  const fetcher = useCallback(
    (signal) => fetchDestinations(toListQuery(filters, PUBLIC_PAGE_SIZE), { signal }),
    [filters],
  )
  const { data: result, loading, error, reload } = useAsyncData(fetcher)

  // URL trỏ tới trang vượt quá số trang hiện có (ví dụ dữ liệu vừa giảm) thì về trang cuối.
  const totalPages = result?.pagination?.totalPages ?? 0
  useEffect(() => {
    if (!loading && totalPages > 0 && filters.page > totalPages) {
      setSearchParams(toSearchParams({ ...filters, page: totalPages }), { replace: true })
    }
  }, [filters, loading, setSearchParams, totalPages])

  const applyFilters = (changes) => {
    // Đổi điều kiện tra cứu thì quay về trang 1; chỉ đổi trang thì giữ nguyên bộ lọc.
    const next = { ...filters, ...changes, page: changes.page ?? 1 }
    setSearchParams(toSearchParams(next))
  }

  const submitKeyword = (value) => applyFilters({ keyword: value.trim() })

  const changePage = (page) => {
    applyFilters({ page })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const destinations = result?.destinations ?? []
  const totalItems = result?.pagination?.totalItems ?? 0

  return (
    <>
      <div className="page-heading">
        <h1>Địa điểm du lịch</h1>
        <p>Khám phá các điểm đến nổi bật ở Đồng bằng sông Cửu Long.</p>
      </div>

      <Card className="page-card destination-filter">
        <div className="destination-filter-grid">
          <Input.Search
            className="destination-filter-keyword"
            aria-label="Tìm theo tên hoặc địa chỉ"
            placeholder="Tìm theo tên hoặc địa chỉ"
            allowClear
            maxLength={KEYWORD_MAX_LENGTH}
            key={filters.keyword}
            defaultValue={filters.keyword}
            onSearch={submitKeyword}
            enterButton={<Button type="primary" icon={<SearchOutlined />}>Tìm</Button>}
          />
          <Select
            aria-label="Khu vực"
            placeholder="Tất cả khu vực"
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            loading={lookups.loading}
            options={lookups.provinceOptions}
            value={filters.provinceId || undefined}
            onChange={(value) => applyFilters({ provinceId: value || '' })}
          />
          <Select
            aria-label="Loại địa điểm"
            placeholder="Tất cả loại địa điểm"
            allowClear
            loading={lookups.loading}
            options={lookups.typeOptions}
            value={filters.typeId || undefined}
            onChange={(value) => applyFilters({ typeId: value || '' })}
          />
          <Select
            aria-label="Sắp xếp"
            options={SORT_OPTIONS}
            value={filters.sort || 'name_asc'}
            onChange={(value) => applyFilters({ sort: value === 'name_asc' ? '' : value })}
          />
        </div>
        {lookups.error && (
          <p className="destination-filter-warning">
            Không tải được danh mục khu vực hoặc loại địa điểm.{' '}
            <Button type="link" size="small" onClick={lookups.reload}>Thử lại</Button>
          </p>
        )}
      </Card>

      {error ? (
        <ErrorState
          title="Không thể tải danh sách địa điểm"
          description={getDestinationErrorMessage(error)}
          onRetry={reload}
        />
      ) : !result && loading ? (
        <LoadingState label="Đang tải địa điểm..." />
      ) : (
        <Spin spinning={loading} description="Đang tải...">
          <p className="destination-result-count" aria-live="polite">
            {totalItems > 0 ? `Tìm thấy ${totalItems} địa điểm` : ''}
          </p>
          {destinations.length === 0 ? (
            <Card className="page-card">
              <EmptyState description={getEmptyMessage(filters)} />
            </Card>
          ) : (
            <div className="destination-grid">
              {destinations.map((destination, index) => (
                <Reveal key={destination.DD_MA} delay={index * 60}>
                  <DestinationCard destination={destination} />
                </Reveal>
              ))}
            </div>
          )}
          {totalItems > PUBLIC_PAGE_SIZE && (
            <Pagination
              className="destination-pagination"
              current={filters.page}
              pageSize={PUBLIC_PAGE_SIZE}
              total={totalItems}
              showSizeChanger={false}
              onChange={changePage}
            />
          )}
        </Spin>
      )}
    </>
  )
}
