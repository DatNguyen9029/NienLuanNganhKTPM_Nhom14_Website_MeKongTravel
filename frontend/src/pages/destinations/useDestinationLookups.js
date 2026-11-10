import { useCallback, useMemo } from 'react'
import { fetchDestinationTypes, fetchProvinces } from '../../lib/destination-api.js'
import useAsyncData from './useAsyncData.js'
import { formatAreaLabel } from './destination-utils.js'

// Danh mục khu vực (tỉnh cũ) và loại địa điểm cho combobox lọc và form Admin.
export default function useDestinationLookups() {
  const fetcher = useCallback(async () => {
    const [provinces, types] = await Promise.all([fetchProvinces(), fetchDestinationTypes()])
    return { provinces, types }
  }, [])
  const { data, loading, error, reload } = useAsyncData(fetcher)

  return useMemo(() => {
    const provinces = data?.provinces ?? []
    const types = data?.types ?? []
    return {
      provinces,
      types,
      loading,
      error,
      reload,
      provinceOptions: provinces.map((province) => ({ value: province.TT_MA, label: formatAreaLabel(province.TT_TEN) })),
      typeOptions: types.map((type) => ({ value: type.LDD_MA, label: type.LDD_TEN })),
    }
  }, [data, error, loading, reload])
}
