import { expect, test } from '@playwright/test'
import { writeFile } from 'node:fs/promises'

test.beforeEach(async ({ page }) => {
  const events = []
  page.on('response', (response) => {
    const url = new URL(response.url())
    if (url.origin === 'http://127.0.0.1:3100' && url.pathname.startsWith('/api/')) {
      events.push({ method: response.request().method(), path: url.pathname, query: url.search, status: response.status() })
    }
  })
  page.on('requestfailed', (request) => {
    const url = new URL(request.url())
    if (url.origin === 'http://127.0.0.1:3100') {
      events.push({ method: request.method(), path: url.pathname, outcome: 'requestfailed' })
    }
  })
  page.t50SafeEvents = events
})

test.afterEach(async ({ page }, testInfo) => {
  await writeFile(testInfo.outputPath('safe-network.json'), JSON.stringify({
    evidenceType: 'browser-mock-only',
    title: testInfo.title,
    status: testInfo.status,
    events: page.t50SafeEvents,
  }, null, 2))
  await testInfo.attach('safe-network', {
    body: Buffer.from(JSON.stringify({ evidenceType: 'browser-mock-only', events: page.t50SafeEvents }, null, 2)),
    contentType: 'application/json',
  })
  if (!page.isClosed()) {
    await page.screenshot({ path: testInfo.outputPath('final-ui.png'), fullPage: true })
  }
})

const admin = {
  ND_MA: 'e2e-admin',
  ND_HO_TEN: 'Admin E2E',
  ND_EMAIL: 'e2e-admin@example.com',
  ND_VAI_TRO: 'ADMIN',
  ND_TRANG_THAI: 'HOAT_DONG',
  ND_NGAY_TAO: '2026-01-01T00:00:00.000Z',
  ND_NGAY_CAP_NHAT: null,
}

const user = {
  ND_MA: 'e2e-user',
  ND_HO_TEN: 'Người dùng E2E',
  ND_EMAIL: 'e2e-user@example.com',
  ND_VAI_TRO: 'USER',
  ND_TRANG_THAI: 'HOAT_DONG',
  ND_NGAY_TAO: '2026-01-01T00:00:00.000Z',
  ND_NGAY_CAP_NHAT: null,
}

const setSession = async (page, role) => {
  const account = role === 'ADMIN' ? admin : user
  const token = role === 'ADMIN' ? 'e2e-admin-token' : 'e2e-user-token'
  await page.addInitScript(({ nextToken, nextUser }) => {
    localStorage.setItem('accessToken', nextToken)
    localStorage.setItem('authUser', JSON.stringify(nextUser))
  }, { nextToken: token, nextUser: account })
}

const makeUsers = () => [
  admin,
  ...Array.from({ length: 24 }, (_, index) => ({
    ND_MA: `e2e-user-${String(index + 1).padStart(2, '0')}`,
    ND_HO_TEN: `User ${String(index + 1).padStart(2, '0')}`,
    ND_EMAIL: `user-${String(index + 1).padStart(2, '0')}@example.com`,
    ND_VAI_TRO: 'USER',
    ND_TRANG_THAI: (index + 1) % 4 === 0 ? 'DA_KHOA' : 'HOAT_DONG',
    ND_NGAY_TAO: '2026-01-01T00:00:00.000Z',
    ND_NGAY_CAP_NHAT: null,
  })),
]

const installUsersApi = async (page, options = {}) => {
  const requests = []
  let patchCount = 0
  let initialFailures = options.initialFailures || 0
  const users = makeUsers()
  if (options.longName) users[2].ND_HO_TEN = `User 02 ${'Thông tin kiểm thử dài '.repeat(8)}`

  await page.route('**/api/admin/users**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === 'PATCH') {
      patchCount += 1
      if (options.patchDelay) await new Promise((resolve) => setTimeout(resolve, options.patchDelay))
      if (options.patchError) return route.fulfill({
        status: options.patchError,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, error: { code: options.patchError === 404 ? 'RESOURCE_NOT_FOUND' : 'VALIDATION_ERROR', message: 'Lỗi mutation mô phỏng T50.' } }),
      })
      const id = decodeURIComponent(url.pathname.split('/').at(-2))
      const target = users.find((entry) => entry.ND_MA === id)
      if (options.shrinkOnPatch) users.splice(10)
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { user: { ...target, ND_TRANG_THAI: 'DA_KHOA' } },
        }),
      })
    }

    requests.push(url)
    if (initialFailures > 0) {
      initialFailures -= 1
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Lỗi mô phỏng T50.' } }),
      })
    }

    const search = (url.searchParams.get('search') || '').toLowerCase()
    if (search === 'slow') await new Promise((resolve) => setTimeout(resolve, 900))
    const status = url.searchParams.get('status') || ''
    const pageNumber = Number(url.searchParams.get('page') || 1)
    const pageSize = Number(url.searchParams.get('pageSize') || 20)
    const filtered = users.filter((entry) => (
      (!search || `${entry.ND_HO_TEN} ${entry.ND_EMAIL}`.toLowerCase().includes(search))
      && (!status || entry.ND_TRANG_THAI === status)
    ))
    const start = (pageNumber - 1) * pageSize
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          users: filtered.slice(start, start + pageSize),
          pagination: {
            page: pageNumber,
            pageSize,
            total: filtered.length,
            totalPages: filtered.length ? Math.ceil(filtered.length / pageSize) : 0,
          },
        },
      }),
    })
  })

  return {
    requests,
    users,
    getPatchCount: () => patchCount,
  }
}

const pdf = (name) => ({
  name,
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7\nT50 E2E\n%%EOF', 'ascii'),
})

const fillSupportForm = async (page, marker) => {
  await page.getByPlaceholder('Ví dụ: Không thể đăng nhập tài khoản').fill(`T50 ${marker} hợp lệ`)
  await page.getByPlaceholder(/Mô tả chi tiết tình huống/).fill(`Nội dung kiểm thử T50 ${marker} có đủ độ dài yêu cầu.`)
}

test.describe.configure({ mode: 'default' })

test('T50-41-02: Guest và USER bị chặn khỏi trang Admin', async ({ page }, testInfo) => {
  await page.goto('/admin/users')
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('heading', { name: 'Quản lý người dùng' })).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('guest-redirect.png'), fullPage: true })

  await page.evaluate(({ nextToken, nextUser }) => {
    localStorage.setItem('accessToken', nextToken)
    localStorage.setItem('authUser', JSON.stringify(nextUser))
  }, { nextToken: 'e2e-user-token', nextUser: user })
  await page.goto('/admin/users')
  await expect(page).toHaveURL('http://127.0.0.1:4173/')
  await expect(page.getByRole('heading', { name: 'Quản lý người dùng' })).toHaveCount(0)
})

test('T50-41-04/05/06/07/10: search, filter, pagination, detail và self-lock UI', async ({ page }) => {
  await setSession(page, 'ADMIN')
  const api = await installUsersApi(page)
  await page.goto('/admin/users')
  await expect(page.getByRole('heading', { name: 'Quản lý người dùng' })).toBeVisible()
  await expect(page.getByText('25 người dùng', { exact: true })).toBeVisible()

  const search = page.getByLabel('Tìm người dùng theo họ tên hoặc email')
  await search.fill('  User 05  ')
  await expect(page.getByText('User 05', { exact: true })).toBeVisible()
  await expect.poll(() => api.requests.some((url) => (
    url.searchParams.get('search') === 'User 05' && url.searchParams.get('page') === '1'
  ))).toBeTruthy()

  await search.clear()
  await page.getByLabel('Lọc trạng thái tài khoản').click()
  await page.getByText('Đã khóa', { exact: true }).last().click()
  await expect(page.getByText('User 04', { exact: true })).toBeVisible()
  await expect.poll(() => api.requests.some((url) => url.searchParams.get('status') === 'DA_KHOA')).toBeTruthy()

  await page.getByLabel('Lọc trạng thái tài khoản').click()
  await page.getByText('Tất cả trạng thái', { exact: true }).last().click()
  await page.locator('.ant-pagination-item-2').click()
  await expect(page.getByText('User 20', { exact: true })).toBeVisible()
  await expect.poll(() => api.requests.some((url) => url.searchParams.get('page') === '2')).toBeTruthy()

  await page.locator('.ant-pagination-item-1').click()
  const userRow = page.getByRole('row').filter({ hasText: 'User 01' })
  await userRow.getByRole('button', { name: 'Chi tiết' }).click()
  await expect(page.getByText('Chi tiết người dùng', { exact: true })).toBeVisible()
  await expect(page.getByRole('dialog').getByText('user-01@example.com')).toBeVisible()
  await page.getByRole('button', { name: 'Đóng' }).click()

  const adminRow = page.getByRole('row').filter({ hasText: 'Admin E2E' })
  await expect(adminRow.getByRole('button', { name: 'Khóa' })).toBeDisabled()
  await expect(adminRow.getByRole('note', { name: 'Không thể tự khóa tài khoản đang đăng nhập.' })).toBeVisible()
  await adminRow.getByRole('note').hover()
  await expect(page.getByRole('tooltip')).toHaveText('Không thể tự khóa tài khoản đang đăng nhập.')
})

test('T50-41-04: tên/email, trim, debounce, reset trang và empty state', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  const api = await installUsersApi(page)
  await page.goto('/admin/users')
  await expect(page.getByText('25 người dùng', { exact: true })).toBeVisible()
  await page.locator('.ant-pagination-item-2').click()
  await expect(page.getByText('User 20', { exact: true })).toBeVisible()
  const search = page.getByLabel('Tìm người dùng theo họ tên hoặc email')
  const before = api.requests.length
  await search.fill('User 05')
  // A short bounded observation proves that requests are not sent on every keystroke.
  await page.waitForTimeout(180)
  expect(api.requests.length).toBe(before)
  await expect.poll(() => api.requests.length).toBeGreaterThan(before)
  await expect(page.getByText('User 05', { exact: true })).toBeVisible()
  expect(api.requests.at(-1).searchParams.get('page')).toBe('1')
  await page.screenshot({ path: testInfo.outputPath('search-name.png'), fullPage: true })
  for (const input of ['user-06@example.com', '  user-06@example.com  ']) {
    await search.fill(input)
    await expect(page.getByText('User 06', { exact: true })).toBeVisible()
    await expect.poll(() => api.requests.at(-1).searchParams.get('search')).toBe(input.trim())
  }
  await page.screenshot({ path: testInfo.outputPath('search-email-trim.png'), fullPage: true })
  await search.fill('t50-no-such-user')
  await expect(page.getByText('Không tìm thấy người dùng phù hợp.')).toBeVisible()
  expect(api.requests.at(-1).searchParams.get('search')).toBe('t50-no-such-user')
  await search.fill('x'.repeat(300))
  await expect(search).toHaveValue('x'.repeat(254))
  await expect.poll(() => api.requests.at(-1).searchParams.get('search')?.length).toBe(254)
})

test('T50-41-07: chi tiết hai dòng độc lập, nội dung dài trên mobile', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  await installUsersApi(page, { longName: true })
  await page.goto('/admin/users')
  const first = page.getByRole('row').filter({ hasText: 'User 01' })
  await first.getByRole('button', { name: 'Chi tiết' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('e2e-user-01', { exact: true })).toBeVisible()
  await expect(dialog.getByText('user-01@example.com', { exact: true })).toBeVisible()
  await expect(dialog.getByText('Người dùng', { exact: true })).toBeVisible()
  await expect(dialog.getByText('Hoạt động', { exact: true })).toBeVisible()
  await expect(dialog.getByText('Ngày tạo', { exact: true })).toBeVisible()
  await expect(dialog.getByText('Ngày cập nhật', { exact: true })).toBeVisible()
  await expect(dialog).not.toContainText(/ND_MAT_KHAU_HASH|JWT_SECRET|password/i)
  await page.screenshot({ path: testInfo.outputPath('detail-first.png'), fullPage: true })
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click()
  await page.getByRole('row').filter({ hasText: 'User 02' }).getByRole('button', { name: 'Chi tiết' }).click()
  await expect(dialog.getByText('e2e-user-02', { exact: true })).toBeVisible()
  await expect(dialog.getByText('user-02@example.com', { exact: true })).toBeVisible()
  await expect(dialog).not.toContainText('user-01@example.com')
  await page.setViewportSize({ width: 375, height: 812 })
  await expect(dialog).toBeVisible()
  await expect.poll(async () => {
    const rect = await dialog.boundingBox()
    return rect.x + rect.width
  }).toBeLessThanOrEqual(375)
  const bounds = await dialog.boundingBox()
  expect(bounds.width).toBeLessThanOrEqual(375)
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  await page.screenshot({ path: testInfo.outputPath('detail-second-mobile.png'), fullPage: true, animations: 'disabled' })
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click()
  await expect(dialog).toHaveCount(0)
})

test('T50-41-11/12: retry 500, stale response và chống PATCH trùng', async ({ page }) => {
  await setSession(page, 'ADMIN')
  const api = await installUsersApi(page, { initialFailures: 1, patchDelay: 500 })
  await page.goto('/admin/users')
  await expect(page.getByText('Không thể tải danh sách người dùng')).toBeVisible()
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByText('25 người dùng', { exact: true })).toBeVisible()

  const search = page.getByLabel('Tìm người dùng theo họ tên hoặc email')
  await search.fill('slow')
  await page.waitForRequest((request) => request.url().includes('search=slow'))
  await search.fill('User 03')
  await expect(page.getByText('User 03', { exact: true })).toBeVisible()
  await page.waitForTimeout(1000)
  await expect(page.getByText('User 03', { exact: true })).toBeVisible()

  await search.clear()
  const row = page.getByRole('row').filter({ hasText: 'User 01' })
  await row.getByRole('button', { name: 'Khóa' }).click()
  const confirm = page.getByRole('button', { name: 'Xác nhận khóa' })
  await confirm.click({ clickCount: 2 })
  await expect.poll(() => api.getPatchCount()).toBe(1)
})

test('T50-44-07/12: ba upload tuần tự và double-submit chỉ tạo một request', async ({ page }) => {
  await setSession(page, 'USER')
  let createCount = 0
  let activeUploads = 0
  let maxActiveUploads = 0
  let uploadCount = 0
  await page.route('**/api/support', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    createCount += 1
    await new Promise((resolve) => setTimeout(resolve, 250))
    return route.continue()
  })
  await page.route('**/api/support/*/attachments', async (route) => {
    activeUploads += 1
    maxActiveUploads = Math.max(maxActiveUploads, activeUploads)
    uploadCount += 1
    await new Promise((resolve) => setTimeout(resolve, 150))
    try {
      const response = await route.fetch()
      return await route.fulfill({ response })
    } finally {
      activeUploads -= 1
    }
  })

  await page.goto('/support')
  await fillSupportForm(page, 'waterfall')
  await page.locator('input[type=file]').setInputFiles([pdf('one.pdf'), pdf('two.pdf'), pdf('three.pdf')])
  await expect(page.getByLabel('Tệp đã chọn')).toContainText('three.pdf')
  await page.locator('button[type=submit]').click({ clickCount: 2 })
  await expect(page.getByText('Yêu cầu đã được tiếp nhận')).toBeVisible()
  expect(createCount).toBe(1)
  expect(uploadCount).toBe(3)
  expect(maxActiveUploads).toBe(1)
})

test('T50-44-13/14: partial retry an toàn và network error không tự retry', async ({ page }) => {
  await setSession(page, 'USER')
  let createCount = 0
  let uploadCount = 0
  await page.route('**/api/support', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    createCount += 1
    return route.continue()
  })
  await page.route('**/api/support/*/attachments', async (route) => {
    uploadCount += 1
    if (uploadCount === 2) {
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Tệp mô phỏng không hợp lệ.' } }),
      })
    }
    return route.continue()
  })

  await page.goto('/support')
  await fillSupportForm(page, 'partial')
  await page.locator('input[type=file]').setInputFiles([pdf('success-a.pdf'), pdf('retry.pdf'), pdf('success-b.pdf')])
  await page.locator('button[type=submit]').click()
  await expect(page.getByLabel('Kết quả tải tệp')).toBeVisible()
  await expect(page.getByRole('button', { name: /Thử tải lại 1 tệp an toàn/ })).toBeVisible()
  await page.getByRole('button', { name: /Thử tải lại 1 tệp an toàn/ }).click()
  await expect(page.getByText('Yêu cầu đã được tiếp nhận')).toBeVisible()
  expect(createCount).toBe(1)
  expect(uploadCount).toBe(4)

  await page.getByRole('button', { name: 'Gửi yêu cầu khác' }).click()
  await page.unroute('**/api/support')
  let uncertainCreateCount = 0
  await page.route('**/api/support', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    uncertainCreateCount += 1
    return route.abort('failed')
  })
  await fillSupportForm(page, 'uncertain')
  await page.locator('button[type=submit]').click()
  await expect(page.getByText('Chưa xác định yêu cầu đã được lưu hay chưa')).toBeVisible()
  await page.waitForTimeout(700)
  expect(uncertainCreateCount).toBe(1)
  await expect(page.getByRole('button', { name: 'Gửi lại dù có thể trùng' })).toBeVisible()
})

test('T50-45-05/08/15: pagination, download lỗi, retry và mutation lock', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  let downloads = 0
  page.on('download', () => { downloads += 1 })
  const supports = Array.from({ length: 25 }, (_, index) => ({
    YCHT_MA: `support-${String(index + 1).padStart(2, '0')}`,
    YCHT_TIEU_DE: `Support ${String(index + 1).padStart(2, '0')}`,
    YCHT_TRANG_THAI: 'CHO_XU_LY',
    YCHT_NGAY_TAO: '2026-01-01T00:00:00.000Z',
    YCHT_NGAY_CAP_NHAT: null,
    sender: { ND_MA: 'e2e-user', ND_HO_TEN: 'Người dùng E2E', ND_EMAIL: 'e2e-user@example.com' },
  }))
  let listFailures = 1
  let patchCount = 0
  await page.route('**/api/admin/support**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === 'PATCH') {
      patchCount += 1
      await new Promise((resolve) => setTimeout(resolve, 400))
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            supportRequest: supports[0],
            historyEntry: {
              LSHT_MA: 'history-e2e',
              LSHT_LOAI_THAO_TAC: 'PHAN_HOI',
              LSHT_TRANG_THAI_CU: null,
              LSHT_TRANG_THAI_MOI: null,
              LSHT_NOI_DUNG: 'Phản hồi T50',
              LSHT_NGAY_TAO: '2026-01-01T00:10:00.000Z',
              admin: { ND_HO_TEN: 'Admin E2E' },
            },
          },
        }),
      })
    }
    const detailMatch = url.pathname.match(/\/api\/admin\/support\/(.+)$/)
    if (detailMatch) {
      const requestItem = supports.find((entry) => entry.YCHT_MA === decodeURIComponent(detailMatch[1])) || supports[0]
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            supportRequest: {
              ...requestItem,
              YCHT_NOI_DUNG: 'Nội dung yêu cầu T50.',
              attachments: [{
                TEP_MA: 'attachment-e2e',
                TEP_TEN: 'e2e-document.pdf',
                TEP_LOAI_MIME: 'application/pdf',
                TEP_DUNG_LUONG: 42,
                TEP_NGAY_TAI_LEN: '2026-01-01T00:05:00.000Z',
              }],
              history: [],
            },
          },
        }),
      })
    }
    if (listFailures > 0) {
      listFailures -= 1
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Lỗi danh sách mô phỏng.' } }),
      })
    }
    const pageNumber = Number(url.searchParams.get('page') || 1)
    const pageSize = Number(url.searchParams.get('pageSize') || 20)
    const start = (pageNumber - 1) * pageSize
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          supportRequests: supports.slice(start, start + pageSize),
          pagination: { page: pageNumber, pageSize, total: supports.length, totalPages: Math.ceil(supports.length / pageSize) },
        },
      }),
    })
  })
  await page.route('**/api/support/attachments/*/download', async (route) => route.fulfill({
    status: 500,
    contentType: 'application/json',
    body: JSON.stringify({ success: false, error: { code: 'DOWNLOAD_ERROR', message: 'Không thể tải tệp mô phỏng.' } }),
  }))

  await page.goto('/admin/support')
  await expect(page.getByText('Không thể tải danh sách yêu cầu hỗ trợ')).toBeVisible()
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByText('25 yêu cầu', { exact: true })).toBeVisible()
  await page.locator('.ant-pagination-item-2').click()
  await expect(page.getByText('Support 21', { exact: true })).toBeVisible()

  await page.locator('.ant-pagination-item-1').click()
  const row = page.getByRole('row').filter({ hasText: 'Support 01' })
  await row.getByRole('button', { name: 'Chi tiết' }).click()
  await expect(page.getByText('Chi tiết yêu cầu hỗ trợ')).toBeVisible()
  await page.getByRole('button', { name: 'Tải xuống' }).click()
  await expect(page.getByText('Không thể tải tệp mô phỏng.')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('download-json-error.png'), fullPage: true })
  await page.unroute('**/api/support/attachments/*/download')
  await page.route('**/api/support/attachments/*/download', (route) => route.abort('failed'))
  await page.getByRole('button', { name: 'Tải xuống' }).click()
  await expect(page.getByText('Không thể kết nối máy chủ. Hãy kiểm tra mạng và thử lại.', { exact: true })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('download-network-error.png'), fullPage: true })
  expect(downloads).toBe(0)

  await page.getByPlaceholder('Nhập nội dung phản hồi hoặc ghi chú xử lý...').fill('Phản hồi T50')
  await page.getByRole('button', { name: 'Xác nhận thao tác' }).click()
  const confirm = page.getByRole('button', { name: 'Xác nhận lưu' })
  await confirm.click({ clickCount: 2 })
  await expect.poll(() => patchCount).toBe(1)
})

const choosePageSize = async (page, size) => {
  await page.getByRole('combobox', { name: 'Page Size' }).click()
  await page.getByRole('option', { name: `${size} dòng / trang`, exact: true }).click()
}

const chooseStatus = async (page, label, value) => {
  await page.getByLabel(label).click()
  await page.locator('.ant-select-dropdown:visible').getByText(value, { exact: true }).last().click()
}

test('FINAL T41-05/06: mọi trạng thái và pageSize UI với query server-side', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  const api = await installUsersApi(page)
  await page.goto('/admin/users')
  await expect(page.getByText('25 người dùng', { exact: true })).toBeVisible()
  await choosePageSize(page, 10)
  await expect.poll(() => api.requests.at(-1).searchParams.get('pageSize')).toBe('10')
  const firstIds = await page.locator('tbody tr[data-row-key]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-row-key')))
  await page.locator('.ant-pagination-item-2').click()
  await expect(page.getByText('User 10', { exact: true })).toBeVisible()
  const secondIds = await page.locator('tbody tr[data-row-key]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-row-key')))
  expect(secondIds.some((id) => firstIds.includes(id))).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('users-page2.png'), fullPage: true })
  for (const size of [20, 50, 100, 10]) {
    await choosePageSize(page, size)
    await expect.poll(() => api.requests.at(-1).searchParams.get('pageSize')).toBe(String(size))
    expect(api.requests.at(-1).searchParams.get('page')).toBe('1')
  }
  for (const [label, status] of [['Hoạt động', 'HOAT_DONG'], ['Đã khóa', 'DA_KHOA'], ['Tất cả trạng thái', '']]) {
    await chooseStatus(page, 'Lọc trạng thái tài khoản', label)
    await expect.poll(() => api.requests.at(-1).searchParams.get('status') || '').toBe(status)
    const count = api.users.filter((entry) => !status || entry.ND_TRANG_THAI === status).length
    await expect(page.getByText(`${count} người dùng`, { exact: true })).toBeVisible()
    if (status) await expect(page.locator('tbody .admin-users-status-' + status.toLowerCase())).toHaveCount(Math.min(count, 10))
    await page.screenshot({ path: testInfo.outputPath(`users-status-${status || 'all'}.png`), fullPage: true })
  }
  await page.getByLabel('Tìm người dùng theo họ tên hoặc email').fill('User')
  await expect(page.getByText('24 người dùng', { exact: true })).toBeVisible()
  await chooseStatus(page, 'Lọc trạng thái tài khoản', 'Hoạt động')
  await expect(page.getByText('18 người dùng', { exact: true })).toBeVisible()
  await page.locator('.ant-pagination-item-2').click()
  await expect.poll(() => api.requests.at(-1).searchParams.get('page')).toBe('2')
  expect(api.requests.at(-1).searchParams.get('search')).toBe('User')
  expect(api.requests.at(-1).searchParams.get('status')).toBe('HOAT_DONG')
})

test('FINAL T41-11: 400/404/500 feedback, reload và 401/403 session', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  let api = await installUsersApi(page, { patchError: 404 })
  await page.goto('/admin/users')
  await page.getByRole('row').filter({ hasText: 'User 01' }).getByRole('button', { name: 'Khóa' }).click()
  const before = api.requests.length
  await page.getByRole('button', { name: 'Xác nhận khóa' }).click()
  await expect(page.getByText('Tài khoản không còn tồn tại. Danh sách sẽ được làm mới.')).toBeVisible()
  await expect.poll(() => api.requests.length).toBeGreaterThan(before)
  await page.screenshot({ path: testInfo.outputPath('users-404-reload.png'), fullPage: true })
  await page.unroute('**/api/admin/users**')
  api = await installUsersApi(page, { patchError: 400, initialFailures: 1 })
  await page.reload()
  await expect(page.getByText('Không thể tải danh sách người dùng')).toBeVisible()
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await page.getByRole('row').filter({ hasText: 'User 01' }).getByRole('button', { name: 'Khóa' }).click()
  await page.getByRole('button', { name: 'Xác nhận khóa' }).click()
  await expect(page.getByText('Lỗi mutation mô phỏng T50.')).toBeVisible()
  await page.unroute('**/api/admin/users**')
  await page.route('**/api/admin/users**', (route) => route.fulfill({
    status: 403, contentType: 'application/json',
    body: JSON.stringify({ success: false, error: { code: 'AUTH_ADMIN_REQUIRED', message: 'Không có quyền quản trị T50.' } }),
  }))
  await page.reload()
  await expect(page.getByText('Không có quyền quản trị T50.')).toBeVisible()
  await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('users-403.png'), fullPage: true })
  await page.unroute('**/api/admin/users**')
  await page.route('**/api/admin/users**', (route) => route.fulfill({
    status: 401, contentType: 'application/json',
    body: JSON.stringify({ success: false, error: { code: 'AUTH_TOKEN_EXPIRED', message: 'Phiên hết hạn.' } }),
  }))
  await page.reload()
  await expect(page).toHaveURL(/\/login$/)
  expect(await page.evaluate(() => localStorage.getItem('accessToken') === null && localStorage.getItem('authUser') === null)).toBe(true)
})

test('FINAL T41-12: mutation một lần và trang cuối tự điều chỉnh khi tổng giảm', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  const api = await installUsersApi(page, { shrinkOnPatch: true, patchDelay: 500 })
  await page.goto('/admin/users')
  await choosePageSize(page, 10)
  await page.locator('.ant-pagination-item-3').click()
  await expect(page.getByText('User 21', { exact: true })).toBeVisible()
  await page.getByRole('row').filter({ hasText: 'User 21' }).getByRole('button', { name: 'Khóa' }).click()
  const confirm = page.getByRole('button', { name: 'Xác nhận khóa' })
  await confirm.click({ clickCount: 2 })
  await expect(page.getByText('10 người dùng', { exact: true })).toBeVisible()
  await expect.poll(() => api.requests.at(-1).searchParams.get('page')).toBe('1')
  expect(api.getPatchCount()).toBe(1)
  await expect(page.getByText('User 21', { exact: true })).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('users-last-page-corrected.png'), fullPage: true })
})

const installSupportApi = async (page, state = {}) => {
  const requests = []
  const items = Array.from({ length: 45 }, (_, index) => ({
    YCHT_MA: `final-support-${index + 1}`,
    YCHT_TIEU_DE: `FINAL Request ${String(index + 1).padStart(2, '0')}`,
    YCHT_TRANG_THAI: index % 3 ? 'CHO_XU_LY' : 'DANG_XU_LY',
    YCHT_NGAY_TAO: '2026-01-01T00:00:00.000Z', YCHT_NGAY_CAP_NHAT: null,
    sender: { ND_MA: user.ND_MA, ND_HO_TEN: user.ND_HO_TEN, ND_EMAIL: user.ND_EMAIL },
  }))
  let patchCount = 0
  await page.route('**/api/admin/support**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    requests.push({ method: request.method(), url })
    const id = url.pathname.split('/')[4]
    const item = items.find((entry) => entry.YCHT_MA === id)
    if (request.method() === 'PATCH') {
      patchCount += 1
      await new Promise((resolve) => setTimeout(resolve, 500))
      state.updated = true
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: {
        supportRequest: item,
        historyEntry: { LSHT_MA: 'final-history', LSHT_LOAI_THAO_TAC: 'PHAN_HOI', LSHT_NOI_DUNG: 'FINAL response', LSHT_NGAY_TAO: '2026-01-01T00:10:00.000Z', admin: { ND_HO_TEN: admin.ND_HO_TEN } },
      } }) })
    }
    if (state.errorStatus && (!id || state.errorDetail)) return route.fulfill({
      status: state.errorStatus, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: state.errorStatus === 404 ? 'RESOURCE_NOT_FOUND' : 'FINAL_ERROR', message: `FINAL HTTP ${state.errorStatus}` } }),
    })
    if (id) {
      if (state.slowId === id) await new Promise((resolve) => setTimeout(resolve, 1500))
      if ((state.refreshFailure && state.updated) || state.missingId === id) return route.fulfill({ status: state.missingId === id ? 404 : 500, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'RESOURCE_NOT_FOUND', message: 'FINAL detail failed' } }) })
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { supportRequest: { ...item, YCHT_NOI_DUNG: `Nội dung ${id}`, attachments: [], history: [] } } }) })
    }
    const search = url.searchParams.get('search') || ''
    const status = url.searchParams.get('status') || ''
    const pageNumber = Number(url.searchParams.get('page') || 1)
    const pageSize = Number(url.searchParams.get('pageSize') || 20)
    let selected = items.filter((entry) => (!search || entry.YCHT_TIEU_DE.includes(search)) && (!status || entry.YCHT_TRANG_THAI === status))
    if (state.shrink && state.updated) selected = selected.slice(0, 5)
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: {
      supportRequests: selected.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
      pagination: { page: pageNumber, pageSize, total: selected.length, totalPages: Math.ceil(selected.length / pageSize) },
    } }) })
  })
  return { requests, getPatchCount: () => patchCount }
}

test('FINAL T45-05: pageSize, search/filter, trang hai và tổng giảm', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  const api = await installSupportApi(page, { shrink: true })
  await page.goto('/admin/support')
  await expect(page.getByText('45 yêu cầu', { exact: true })).toBeVisible()
  for (const size of [10, 20, 50, 100, 10]) {
    await choosePageSize(page, size)
    await expect.poll(() => api.requests.at(-1).url.searchParams.get('pageSize')).toBe(String(size))
    expect(api.requests.at(-1).url.searchParams.get('page')).toBe('1')
  }
  await page.getByLabel('Tìm kiếm yêu cầu hỗ trợ').fill('FINAL')
  await expect.poll(() => api.requests.at(-1).url.searchParams.get('search')).toBe('FINAL')
  await chooseStatus(page, 'Lọc theo trạng thái yêu cầu hỗ trợ', 'Chờ xử lý')
  await expect(page.getByText('30 yêu cầu', { exact: true })).toBeVisible()
  const ids1 = await page.locator('tbody tr[data-row-key]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-row-key')))
  await page.locator('.ant-pagination-item-2').click()
  await expect.poll(() => api.requests.at(-1).url.searchParams.get('page')).toBe('2')
  await expect(page.locator('.ant-pagination-item-active')).toHaveText('2')
  const ids2 = await page.locator('tbody tr[data-row-key]').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-row-key')))
  expect(ids2.some((id) => ids1.includes(id))).toBe(false)
  await page.screenshot({ path: testInfo.outputPath('support-search-filter-page2.png'), fullPage: true })
  await page.getByRole('button', { name: 'Chi tiết' }).first().click()
  await page.getByPlaceholder('Nhập nội dung phản hồi hoặc ghi chú xử lý...').fill('FINAL response')
  await page.getByRole('button', { name: 'Xác nhận thao tác' }).click()
  await page.getByRole('button', { name: 'Xác nhận lưu' }).click()
  await expect(page.getByText('5 yêu cầu', { exact: true })).toBeVisible()
  await expect(page.locator('.ant-pagination-item-active')).toHaveText('1')
  expect(api.getPatchCount()).toBe(1)
})

test('FINAL T45-15: 404 refetch, stale detail, PATCH trùng và refresh 500', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  const state = { missingId: 'final-support-1' }
  const api = await installSupportApi(page, state)
  await page.goto('/admin/support')
  await page.getByRole('row').filter({ hasText: 'FINAL Request 01' }).getByRole('button', { name: 'Chi tiết' }).click()
  await expect(page.getByText('Yêu cầu không còn tồn tại', { exact: true })).toBeVisible()
  await expect.poll(() => api.requests.filter((entry) => entry.url.pathname === '/api/admin/support').length).toBeGreaterThan(1)
  await page.screenshot({ path: testInfo.outputPath('support-404-refetch.png'), fullPage: true })
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  state.missingId = null
  state.slowId = 'final-support-1'
  await page.getByRole('row').filter({ hasText: 'FINAL Request 01' }).getByRole('button', { name: 'Chi tiết' }).click()
  await expect.poll(() => api.requests.filter((entry) => entry.url.pathname.endsWith('/final-support-1')).length).toBeGreaterThan(1)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('row').filter({ hasText: 'FINAL Request 02' }).getByRole('button', { name: 'Chi tiết' }).click()
  await expect(page.getByText('Nội dung final-support-2', { exact: true })).toBeVisible()
  await page.waitForTimeout(1600)
  await expect(page.getByText('Nội dung final-support-2', { exact: true })).toBeVisible()
  await expect(page.getByText('Nội dung final-support-1', { exact: true })).toHaveCount(0)
  state.refreshFailure = true
  await page.getByPlaceholder('Nhập nội dung phản hồi hoặc ghi chú xử lý...').fill('FINAL response')
  await page.getByRole('button', { name: 'Xác nhận thao tác' }).click()
  await page.getByRole('button', { name: 'Xác nhận lưu' }).click({ clickCount: 2 })
  await expect(page.getByPlaceholder('Nhập nội dung phản hồi hoặc ghi chú xử lý...')).toBeDisabled()
  await expect(page.getByText('Đã cập nhật thành công nhưng chưa thể làm mới chi tiết. Vui lòng thử lại.')).toBeVisible()
  expect(api.getPatchCount()).toBe(1)
  await page.screenshot({ path: testInfo.outputPath('support-update-refresh-failed.png'), fullPage: true })
})

test('FINAL T45-15: phiên 401 và forbidden 403 không lộ dữ liệu', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  const state = { errorStatus: 403 }
  await installSupportApi(page, state)
  await page.goto('/admin/support')
  await expect(page.getByText('FINAL HTTP 403', { exact: true })).toBeVisible()
  await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('support-403.png'), fullPage: true })
  state.errorStatus = 401
  await page.reload()
  await expect(page).toHaveURL(/\/login$/)
  expect(await page.evaluate(() => localStorage.getItem('accessToken') === null && localStorage.getItem('authUser') === null)).toBe(true)
})

test('FINAL T44-07: ba biến thể JPG, JPG PNG, JPG PNG PDF và multipart waterfall', async ({ page }, testInfo) => {
  await setSession(page, 'USER')
  const jpg = { name: 'final.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]) }
  const png = { name: 'final.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]) }
  let currentFiles = []
  let creates = 0
  let uploads = 0
  let active = 0
  let maxActive = 0
  let created = false
  await page.route('**/api/support', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    creates += 1
    await new Promise((resolve) => setTimeout(resolve, 150))
    created = true
    return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: { supportRequest: { YCHT_MA: 'final-waterfall', YCHT_TRANG_THAI: 'CHO_XU_LY' } } }) })
  })
  await page.route('**/api/support/*/attachments', async (route) => {
    expect(created).toBe(true)
    active += 1
    maxActive = Math.max(active, maxActive)
    const file = currentFiles[uploads]
    uploads += 1
    const raw = route.request().postDataBuffer().toString('latin1')
    const fields = [...raw.matchAll(/Content-Disposition: form-data; name="([^"]+)"/g)].map((match) => match[1])
    expect(fields).toEqual(['file'])
    expect(raw).toContain(`filename="${file.name}"`)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: { attachment: { TEP_MA: `final-file-${uploads}`, TEP_TEN: file.name, TEP_LOAI_MIME: file.mimeType, TEP_DUNG_LUONG: file.buffer.length } } }) })
    active -= 1
  })
  for (const files of [[jpg], [jpg, png], [jpg, png, pdf('final.pdf')]]) {
    currentFiles = files
    creates = 0
    uploads = 0
    maxActive = 0
    created = false
    await page.goto('/support')
    await fillSupportForm(page, `FINAL types ${files.length}`)
    await page.locator('input[type=file]').setInputFiles(files)
    await expect(page.getByLabel('Tệp đã chọn').locator('.support-selected-file')).toHaveCount(files.length)
    expect(uploads).toBe(0)
    await page.locator('button[type=submit]').click()
    await expect(page.getByText('Yêu cầu đã được tiếp nhận')).toBeVisible()
    expect(creates).toBe(1)
    expect(uploads).toBe(files.length)
    expect(maxActive).toBe(1)
    await page.screenshot({ path: testInfo.outputPath(`upload-${files.length}-types.png`), fullPage: true })
  }
})

test('FINAL T44-14: timeout và 500 create/attachment không tự retry', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  await setSession(page, 'USER')
  for (const variant of ['create-500', 'create-timeout', 'attachment-500', 'attachment-timeout']) {
    await page.unroute('**/api/support')
    await page.unroute('**/api/support/*/attachments')
    let creates = 0
    let uploads = 0
    await page.route('**/api/support', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      creates += 1
      if (variant === 'create-timeout') {
        await new Promise((resolve) => setTimeout(resolve, 16_000))
        return route.fulfill({ status: 500, body: '{}' }).catch(() => {})
      }
      if (variant === 'create-500') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'INTERNAL_ERROR', message: 'FINAL create failed' } }) })
      return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: { supportRequest: { YCHT_MA: 'final-uncertain', YCHT_TRANG_THAI: 'CHO_XU_LY' } } }) })
    })
    await page.route('**/api/support/*/attachments', async (route) => {
      uploads += 1
      if (variant === 'attachment-timeout') {
        await new Promise((resolve) => setTimeout(resolve, 16_000))
        return route.fulfill({ status: 500, body: '{}' }).catch(() => {})
      }
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'INTERNAL_ERROR', message: 'FINAL upload failed' } }) })
    })
    await page.goto('/support')
    await fillSupportForm(page, `FINAL ${variant}`)
    if (variant.startsWith('attachment')) await page.locator('input[type=file]').setInputFiles(pdf('uncertain.pdf'))
    await page.locator('button[type=submit]').click()
    if (variant.startsWith('create')) {
      await expect(page.getByText('Chưa xác định yêu cầu đã được lưu hay chưa')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByPlaceholder('Ví dụ: Không thể đăng nhập tài khoản')).toHaveValue(`T50 FINAL ${variant} hợp lệ`)
    } else {
      await expect(page.getByLabel('Kết quả tải tệp')).toContainText('Chưa xác định', { timeout: 20_000 })
      await expect(page.getByRole('button', { name: /Thử tải lại/ })).toHaveCount(0)
    }
    await page.waitForTimeout(300)
    expect(creates).toBe(1)
    expect(uploads).toBe(variant.startsWith('attachment') ? 1 : 0)
    await page.screenshot({ path: testInfo.outputPath(`${variant}.png`), fullPage: true })
  }
})

test('FINAL T42-01: Guest USER redirect và Admin tải lookup mock', async ({ page }, testInfo) => {
  await page.goto('/admin/destinations')
  await expect(page).toHaveURL(/\/login$/)
  await setSession(page, 'USER')
  await page.goto('/admin/destinations')
  await expect(page).toHaveURL('http://127.0.0.1:4173/')
  await setSession(page, 'ADMIN')
  const calls = []
  await page.route('**/api/provinces', (route) => {
    calls.push('provinces')
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { provinces: [] } }) })
  })
  await page.route('**/api/destination-types', (route) => {
    calls.push('types')
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { destinationTypes: [] } }) })
  })
  await page.route('**/api/destinations?**', (route) => {
    calls.push('destinations')
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { destinations: [], pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } } }) })
  })
  await page.goto('/admin/destinations')
  await expect(page.getByRole('heading', { name: 'Quản lý địa điểm' })).toBeVisible()
  await expect.poll(() => calls.includes('provinces') && calls.includes('types') && calls.includes('destinations')).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('admin-destinations-empty.png'), fullPage: true })
})

test('FINAL T43-01: dữ liệu loại, empty, error và retry UI mock', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  let mode = 'data'
  await page.route('**/api/destination-types', (route) => route.fulfill({
    status: mode === 'error' ? 500 : 200,
    contentType: 'application/json',
    body: JSON.stringify(mode === 'error'
      ? { success: false, error: { code: 'INTERNAL_ERROR', message: 'FINAL lookup failed' } }
      : { success: true, data: { destinationTypes: mode === 'data' ? [{ LDD_MA: 'final-type', LDD_TEN: 'FINAL loại địa điểm', LDD_MO_TA: 'Mô tả mock T50', SO_DIA_DIEM: 2, LDD_NGAY_TAO: '2026-01-01T00:00:00.000Z' }] : [] } }),
  }))
  await page.goto('/admin/destination-types')
  const row = page.getByRole('row').filter({ hasText: 'FINAL loại địa điểm' })
  await expect(row).toContainText('Mô tả mock T50')
  await expect(row.getByRole('button', { name: 'Xóa' })).toBeDisabled()
  await page.screenshot({ path: testInfo.outputPath('types-metadata.png'), fullPage: true })
  mode = 'empty'
  await page.reload()
  await expect(page.getByText('Chưa có loại địa điểm', { exact: true })).toBeVisible()
  mode = 'error'
  await page.reload()
  await expect(page.getByText('Không thể tải loại địa điểm', { exact: true })).toBeVisible()
  mode = 'data'
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect(page.getByText('FINAL loại địa điểm', { exact: true })).toBeVisible()
})

const dashboardStats = (usersTotal = 128) => ({
  users: { total: usersTotal, active: 120, locked: 8, admins: 2, newLast30Days: 5 },
  destinations: { total: 42, active: 40, suspended: 2 },
  itineraries: { total: 17, createdLast30Days: 4 },
  supportRequests: { total: 9, pending: 2, inProgress: 3, resolved: 3, rejected: 1 },
  generatedAt: '2026-01-02T03:04:05.000Z',
})

const emptyDashboardStats = {
  users: { total: 0, active: 0, locked: 0, admins: 0, newLast30Days: 0 },
  destinations: { total: 0, active: 0, suspended: 0 },
  itineraries: { total: 0, createdLast30Days: 0 },
  supportRequests: { total: 0, pending: 0, inProgress: 0, resolved: 0, rejected: 0 },
  generatedAt: '2026-01-02T03:04:05.000Z',
}

test('FINAL Dashboard: skeleton, số liệu thật, làm mới và empty state', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  let statsCalls = 0
  let releaseFirst
  const firstRequestGate = new Promise((resolve) => { releaseFirst = resolve })
  let mode = 'data'

  await page.route('**/api/admin/stats', async (route) => {
    statsCalls += 1
    if (statsCalls === 1) await firstRequestGate
    const data = mode === 'empty' ? emptyDashboardStats : dashboardStats(statsCalls > 1 ? 129 : 128)
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data }),
    })
  })

  await page.goto('/admin')
  await expect(page.getByLabel('Đang tải thống kê quản trị')).toBeVisible()
  releaseFirst()
  await expect(page.getByRole('heading', { name: 'Tổng quan quản trị' })).toBeVisible()
  await expect(page.getByText('128', { exact: true })).toBeVisible()
  await expect(page.getByText('120 đang hoạt động · 8 đã khóa')).toBeVisible()
  await expect(page.getByText('40 đang hiển thị · 2 ngừng sử dụng')).toBeVisible()
  await expect(page.getByText('4 lịch trình tạo trong 30 ngày')).toBeVisible()
  await expect(page.getByText('2 chờ xử lý · 3 đang xử lý')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('admin-dashboard-data.png'), fullPage: true })

  await page.getByRole('button', { name: 'Làm mới' }).click()
  await expect.poll(() => statsCalls).toBe(2)
  await expect(page.getByText('129', { exact: true })).toBeVisible()
  await expect(page.getByText('Đã cập nhật số liệu mới nhất.')).toBeVisible()

  mode = 'empty'
  await page.reload()
  await expect(page.getByText('Hệ thống chưa có dữ liệu để thống kê.', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Quản lý người dùng' })).toBeVisible()
})

test('FINAL Dashboard: lỗi tải, thử lại và giữ dữ liệu sau khi retry', async ({ page }, testInfo) => {
  await setSession(page, 'ADMIN')
  let mode = 'error'
  let statsCalls = 0

  await page.route('**/api/admin/stats', async (route) => {
    statsCalls += 1
    if (mode === 'error') {
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          error: { code: 'INTERNAL_ERROR', message: 'FINAL dashboard failed' },
        }),
      })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: dashboardStats() }),
    })
  })

  await page.goto('/admin')
  await expect(page.getByText('Không thể tải thống kê quản trị', { exact: true })).toBeVisible()
  await expect(page.getByText('FINAL dashboard failed')).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('admin-dashboard-error.png'), fullPage: true })

  mode = 'data'
  await page.getByRole('button', { name: 'Thử lại' }).click()
  await expect.poll(() => statsCalls).toBe(2)
  await expect(page.getByText('128', { exact: true })).toBeVisible()
  await expect(page.getByText('Không thể tải thống kê quản trị', { exact: true })).toHaveCount(0)
})

const e2eProvinces = [
  { TT_MA: 'CT', TT_TEN: 'Cần Thơ' },
  { TT_MA: 'ST', TT_TEN: 'Sóc Trăng' },
]

const e2eDestinations = {
  CT: {
    DD_MA: 'DD-CT',
    DD_TEN: 'Chợ nổi Cái Răng',
    DD_DIA_CHI: 'Ninh Kiều, Cần Thơ',
    TT_TEN: 'Cần Thơ',
    LDD_TEN: 'Chợ',
    DD_CHI_PHI_THAM_KHAO: 10000,
  },
  ST: {
    DD_MA: 'DD-ST',
    DD_TEN: 'Chùa Dơi',
    DD_DIA_CHI: 'Mỹ Xuyên, Sóc Trăng',
    TT_TEN: 'Sóc Trăng',
    LDD_TEN: 'Tâm linh',
    DD_CHI_PHI_THAM_KHAO: 15000,
  },
}

const e2eSuggestion = {
  soNgay: 2,
  nhanXet: 'Lịch trình cân bằng giữa khám phá và nghỉ ngơi, phù hợp nhóm hai người.',
  loTrinhTinhThanh: ['Cần Thơ', 'Sóc Trăng', 'Cần Thơ'],
  lichTrinh: [
    {
      thuTu: 1,
      nhanXet: 'Ngày đầu khám phá chợ nổi và ẩm thực địa phương.',
      diaDiem: [{
        maDiaDiem: 'DD-CT',
        gioBatDau: '07:00',
        gioKetThuc: '09:00',
        lyDo: 'Buổi sáng mát mẻ, thuận đường.',
      }],
    },
    {
      thuTu: 2,
      nhanXet: 'Ngày hai tham quan chùa Dơi và mua đặc sản địa phương.',
      diaDiem: [{
        maDiaDiem: 'DD-ST',
        gioBatDau: '08:00',
        gioKetThuc: '10:00',
        lyDo: 'Thuận tuyến trở về Cần Thơ.',
      }],
    },
  ],
}

const chooseProvince = async (page, fieldLabel, optionLabel) => {
  const combobox = page.getByRole('combobox', { name: fieldLabel })
  await combobox.click()
  await combobox.fill(optionLabel)
  await page.keyboard.press('Enter')
}

test('FINAL AI itinerary: tạo đề xuất từ form thật và hiển thị lịch trình', async ({ page }, testInfo) => {
  await setSession(page, 'USER')
  const suggestionBodies = []
  const destinationCalls = []

  await page.route('**/api/provinces', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ success: true, data: { provinces: e2eProvinces } }),
  }))
  await page.route('**/api/destinations?**', (route) => {
    const url = new URL(route.request().url())
    const provinceId = url.searchParams.get('provinceId')
    destinationCalls.push(provinceId)
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: {
          destinations: e2eDestinations[provinceId] ? [e2eDestinations[provinceId]] : [],
          pagination: { page: 1, pageSize: 100, totalItems: 1, totalPages: 1 },
        },
      }),
    })
  })
  await page.route('**/api/ai/itineraries/suggestions', async (route) => {
    suggestionBodies.push(route.request().postDataJSON())
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: e2eSuggestion }),
    })
  })

  await page.goto('/itineraries/new')
  await expect(page.getByRole('heading', { name: 'Tạo lịch trình cùng AI', level: 1 })).toBeVisible()
  await page.getByRole('textbox', { name: 'Tên lịch trình' }).fill('FINAL E2E miền Tây')

  await chooseProvince(page, 'Điểm đến', 'Cần Thơ')
  await chooseProvince(page, 'Điểm đến', 'Sóc Trăng')
  await page.keyboard.press('Escape')
  await chooseProvince(page, 'Điểm đi', 'Cần Thơ')
  await chooseProvince(page, 'Điểm về', 'Cần Thơ')

  await page.getByRole('button', { name: 'Tạo lịch trình', exact: true }).click()
  await expect(page.getByText('Ngày 1', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Ngày 2', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Chợ nổi Cái Răng' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Chùa Dơi' })).toBeVisible()
  await expect(page.getByText('Nhận xét về trải nghiệm', { exact: true })).toBeVisible()
  await expect(page.getByText('Phí tham quan đã biết: 50.000 đ')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Lưu lịch trình' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('ai-itinerary-suggestion.png'), fullPage: true })

  expect(suggestionBodies).toHaveLength(1)
  expect(suggestionBodies[0]).toMatchObject({
    tinhThanhIds: ['CT', 'ST'],
    diemXuatPhatTinhThanhId: 'CT',
    diemKetThucTinhThanhId: 'CT',
    soNgay: 2,
    soNguoi: 2,
  })
  expect(destinationCalls.sort()).toEqual(['CT', 'ST'])
})
