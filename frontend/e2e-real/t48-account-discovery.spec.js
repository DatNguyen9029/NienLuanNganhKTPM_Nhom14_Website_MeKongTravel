import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'

// T48 – E2E tài khoản và khám phá (UC01–UC07) qua UI thật → API thật → MySQL test.
// T52 – Ảnh màn hình 1280/768/390 px cho các màn chính và kiểm tra không tràn ngang.
const require = createRequire(import.meta.url)
const { T48_ACCOUNTS } = require('../../backend/scripts/t48/t48-fixture-accounts.js')

const evidenceDirectory = process.env.T48_EVIDENCE_DIR
const screenshotDirectory = process.env.T52_SCREENSHOT_DIR || 'test-results/t52'

const saveEvidence = async (page, name) => {
  if (!evidenceDirectory) return
  fs.mkdirSync(evidenceDirectory, { recursive: true })
  await page.screenshot({ path: path.join(evidenceDirectory, `${name}.jpg`), type: 'jpeg', quality: 80 })
}

const login = async (page, { email, password }) => {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(email)
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(password)
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).last().click()
}

const fetchDestinations = async (request, query = '') => {
  const response = await request.get(`/api/destinations?pageSize=100${query}`)
  expect(response.ok()).toBe(true)
  const body = await response.json()
  return body.data
}

// Cuộn hết trang để ảnh lazy-load hiện đủ trước khi chụp toàn trang.
const scrollThrough = async (page) => {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += Math.round(window.innerHeight / 2)) {
      window.scrollTo(0, y)
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
    window.scrollTo(0, 0)
  })
  await page.waitForLoadState('networkidle')
}

const resultCount = (page) => page.getByText(/^Tìm thấy \d+ địa điểm$/)

test.describe('T48 · UC01–UC04 tài khoản', () => {
  test('UC01 đăng ký: bắt buộc, sai định dạng, email trùng và đăng ký thành công', async ({ page }) => {
    await page.goto('/register')
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
    for (const message of ['Vui lòng nhập họ và tên', 'Vui lòng nhập email', 'Vui lòng nhập mật khẩu', 'Vui lòng nhập xác nhận mật khẩu']) {
      await expect(page.getByText(message)).toBeVisible()
    }

    await page.getByRole('textbox', { name: 'Họ và tên' }).fill('A')
    await page.getByRole('textbox', { name: 'Email' }).fill('sai-email')
    await page.getByRole('textbox', { name: '* Mật khẩu', exact: true }).fill('abc')
    await page.getByRole('textbox', { name: 'Xác nhận mật khẩu' }).fill('abd')
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
    await expect(page.getByText('Họ tên phải có từ 2 đến 120 ký tự')).toBeVisible()
    await expect(page.getByText('Vui lòng nhập email hợp lệ')).toBeVisible()
    await expect(page.getByText('Mật khẩu phải có từ 8 đến 72 ký tự')).toBeVisible()
    await expect(page.getByText('Mật khẩu xác nhận không khớp')).toBeVisible()
    await saveEvidence(page, 'UC01-loi-validation')

    const fillValid = async (email) => {
      await page.getByRole('textbox', { name: 'Họ và tên' }).fill('Người dùng đăng ký T48')
      await page.getByRole('textbox', { name: 'Email' }).fill(email)
      await page.getByRole('textbox', { name: '* Mật khẩu', exact: true }).fill(T48_ACCOUNTS.user.password)
      await page.getByRole('textbox', { name: 'Xác nhận mật khẩu' }).fill(T48_ACCOUNTS.user.password)
    }

    await fillValid(T48_ACCOUNTS.user.email)
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
    await expect(page.getByRole('alert')).toContainText('Email này đã được đăng ký')
    await saveEvidence(page, 'UC01-email-trung')

    // Email viết hoa phải được lưu dạng chữ thường và chuyển sang trang đăng nhập.
    const newEmail = `T48-Register-${Date.now()}@Example.com`
    await page.goto('/register')
    await fillValid(newEmail)
    await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeVisible()
    await saveEvidence(page, 'UC01-dang-ky-thanh-cong')

    await page.getByRole('textbox', { name: 'Email' }).fill(newEmail.toLowerCase())
    await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(T48_ACCOUNTS.user.password)
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).last().click()
    await expect(page.getByRole('button', { name: /Người dùng đăng ký T48/ })).toBeVisible()
  })

  test('UC02 đăng nhập: sai mật khẩu, tài khoản bị khóa, Enter để đăng nhập', async ({ page }) => {
    await login(page, { email: T48_ACCOUNTS.user.email, password: 'SaiMatKhau123' })
    await expect(page.getByRole('alert')).toContainText('Email hoặc mật khẩu không chính xác')
    await expect(page).toHaveURL(/\/login$/)
    await saveEvidence(page, 'UC02-sai-mat-khau')

    await login(page, T48_ACCOUNTS.locked)
    await expect(page.getByRole('alert')).toContainText('Tài khoản đã bị khóa')
    await saveEvidence(page, 'UC02-tai-khoan-khoa')

    await page.goto('/login')
    await page.getByRole('textbox', { name: 'Email' }).fill(T48_ACCOUNTS.user.email)
    await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(T48_ACCOUNTS.user.password)
    await page.getByRole('textbox', { name: 'Mật khẩu' }).press('Enter')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('button', { name: /Người dùng T48/ })).toBeVisible()
    await saveEvidence(page, 'UC02-dang-nhap-thanh-cong')
  })

  test('UC04 hồ sơ: email chỉ đọc, nút Cập nhật/Hủy theo thay đổi, lưu xong còn sau reload', async ({ page }) => {
    await login(page, T48_ACCOUNTS.user)
    await expect(page).toHaveURL(/\/$/)
    await page.goto('/account')

    const nameBox = page.getByRole('textbox', { name: 'Họ và tên' })
    await expect(nameBox).toHaveValue(T48_ACCOUNTS.user.name)
    await expect(page.getByRole('textbox').first()).toHaveValue(T48_ACCOUNTS.user.email)
    await expect(page.getByRole('textbox').first()).not.toBeEditable()
    await expect(page.getByRole('button', { name: 'Cập nhật' })).toBeDisabled()

    await nameBox.fill('Người dùng T48 đã sửa')
    await expect(page.getByRole('button', { name: 'Cập nhật' })).toBeEnabled()
    await page.getByRole('button', { name: 'Hủy' }).click()
    await expect(nameBox).toHaveValue(T48_ACCOUNTS.user.name)

    await nameBox.fill('Người dùng T48 đã sửa')
    await page.getByRole('button', { name: 'Cập nhật' }).click()
    await expect(page.getByText('Thông tin cá nhân đã được cập nhật.')).toBeVisible()
    await saveEvidence(page, 'UC04-cap-nhat-ho-so')
    await page.reload()
    await expect(page.getByRole('textbox', { name: 'Họ và tên' })).toHaveValue('Người dùng T48 đã sửa')
  })

  test('UC03 đăng xuất: Hủy giữ phiên, xác nhận thì về trang chủ và không vào lại trang riêng', async ({ page }) => {
    await login(page, T48_ACCOUNTS.user)
    await expect(page).toHaveURL(/\/$/)

    await page.getByRole('button', { name: /Người dùng T48/ }).click()
    await page.getByRole('menuitem', { name: 'Đăng xuất' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: /Hủy/ }).click()
    await expect(page.getByRole('button', { name: /Người dùng T48/ })).toBeVisible()

    await page.getByRole('button', { name: /Người dùng T48/ }).click()
    await page.getByRole('menuitem', { name: 'Đăng xuất' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Đăng xuất/ }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('button', { name: 'Đăng nhập' })).toBeVisible()

    await page.goto('/account')
    await expect(page).toHaveURL(/\/login/)
  })
})

test.describe('T48 · UC05–UC07 khám phá địa điểm', () => {
  test('UC05 danh sách: 12 thẻ/trang, chỉ địa điểm hoạt động, tổng số và phân trang khớp API', async ({ page, request }) => {
    const { pagination } = await fetchDestinations(request)
    await page.goto('/destinations')
    await expect(resultCount(page)).toHaveText(`Tìm thấy ${pagination.totalItems} địa điểm`)
    await expect(page.locator('.destination-card')).toHaveCount(12)
    await saveEvidence(page, 'UC05-danh-sach-trang-1')

    const lastPage = Math.ceil(pagination.totalItems / 12)
    await page.locator('.ant-pagination').getByTitle(String(lastPage), { exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`page=${lastPage}`))
    await expect(page.locator('.destination-card')).toHaveCount(pagination.totalItems - 12 * (lastPage - 1))

    // Guest không xem được địa điểm ngừng sử dụng qua API.
    const forbidden = await request.get('/api/destinations?status=NGUNG_SU_DUNG')
    expect(forbidden.status()).toBe(403)
  })

  test('UC06 tra cứu: không phân biệt hoa thường, lọc khu vực, sắp xếp chi phí và kết quả rỗng', async ({ page, request }) => {
    await page.goto('/destinations')
    const search = page.getByRole('searchbox', { name: 'Tìm theo tên hoặc địa chỉ' })
    await search.fill('CHỢ NỔI')
    await search.press('Enter')
    await expect(page).toHaveURL(/keyword=/)
    const keywordResult = await fetchDestinations(request, `&keyword=${encodeURIComponent('chợ nổi')}`)
    await expect(resultCount(page)).toHaveText(`Tìm thấy ${keywordResult.pagination.totalItems} địa điểm`)
    for (const title of await page.locator('.destination-card-title').allInnerTexts()) {
      expect(title.toLowerCase()).toContain('chợ nổi')
    }
    await saveEvidence(page, 'UC06-tim-tu-khoa')

    await search.fill('')
    await search.press('Enter')
    await page.getByRole('combobox', { name: 'Khu vực' }).click()
    await page.locator('.ant-select-dropdown:visible').getByTitle('Kiên Giang (nay thuộc An Giang)').click()
    await expect(page).toHaveURL(/provinceId=/)
    const areaResult = await fetchDestinations(request, `&provinceId=${new URL(page.url()).searchParams.get('provinceId')}`)
    await expect(resultCount(page)).toHaveText(`Tìm thấy ${areaResult.pagination.totalItems} địa điểm`)
    await expect.poll(async () => [...new Set((await page.locator('.destination-card-province').allInnerTexts()).map((area) => area.trim()))])
      .toEqual(['Kiên Giang (nay thuộc An Giang)'])

    await page.getByRole('combobox', { name: 'Sắp xếp' }).click()
    await page.locator('.ant-select-dropdown:visible').getByTitle('Chi phí tăng dần').click()
    await expect(page).toHaveURL(/sort=cost_asc/)
    await expect(page.locator('.destination-card')).toHaveCount(areaResult.pagination.totalItems)
    const readCosts = async () => (await page.locator('.destination-card-cost strong').allInnerTexts())
      .map((text) => (text === 'Miễn phí' ? 0 : Number(text.replace(/\D/g, ''))))
    const sortedResult = await fetchDestinations(request, `&provinceId=${new URL(page.url()).searchParams.get('provinceId')}&sort=cost_asc`)
    // Chờ danh sách tải lại theo thứ tự mới rồi so với thứ tự API trả về.
    await expect.poll(readCosts).toEqual(sortedResult.destinations.map((destination) => Number(destination.DD_CHI_PHI_THAM_KHAO ?? 0)))
    const values = await readCosts()
    expect(values).toEqual([...values].sort((a, b) => a - b))
    await saveEvidence(page, 'UC06-loc-khu-vuc-sap-xep-chi-phi')

    await page.goto('/destinations?keyword=khongcodiadiemnaoten')
    await expect(page.getByText('Không tìm thấy địa điểm phù hợp')).toBeVisible()
    await saveEvidence(page, 'UC06-ket-qua-rong')
  })

  test('UC07 chi tiết: đủ thông tin, trường thiếu ghi "Đang cập nhật", quay lại giữ bộ lọc, 404', async ({ page, request }) => {
    const { destinations } = await fetchDestinations(request)
    const missingHours = destinations.find((destination) => !destination.DD_GIO_MO)
    expect(missingHours, 'seed phải có ít nhất một địa điểm chưa có giờ mở cửa').toBeTruthy()

    await page.goto(`/destinations?keyword=${encodeURIComponent(missingHours.DD_TEN)}`)
    await page.locator('.destination-card-link').first().click()
    await expect(page).toHaveURL(new RegExp(`/destinations/${missingHours.DD_MA}$`))
    await expect(page.getByRole('heading', { level: 1, name: missingHours.DD_TEN })).toBeVisible()
    await expect(page.getByRole('row', { name: /Giờ mở cửa/ })).toContainText('Đang cập nhật')
    await expect(page.getByRole('row', { name: /Địa chỉ/ })).toContainText(missingHours.DD_DIA_CHI)
    await expect(page.getByRole('row', { name: /Khu vực/ })).toContainText(missingHours.TT_TEN)
    await saveEvidence(page, 'UC07-chi-tiet-truong-thieu')

    await page.getByRole('link', { name: /Quay lại danh sách/ }).click()
    await expect(page).toHaveURL(/keyword=/)
    await expect(page.getByRole('searchbox', { name: 'Tìm theo tên hoặc địa chỉ' })).toHaveValue(missingHours.DD_TEN)

    await page.goto('/destinations/khong-ton-tai-t48')
    await expect(page.getByText('Không tìm thấy địa điểm', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Quay lại danh sách' })).toBeVisible()
    await saveEvidence(page, 'UC07-khong-ton-tai')
  })
})

test.describe('T52 · responsive 1280 / 768 / 390 px', () => {
  const viewports = [
    { name: 'desktop-1280', width: 1280, height: 800 },
    { name: 'tablet-768', width: 768, height: 1024 },
    { name: 'mobile-390', width: 390, height: 844 },
  ]

  for (const viewport of viewports) {
    test(`các màn chính không tràn ngang ở ${viewport.name}`, async ({ page, request }) => {
      const { destinations } = await fetchDestinations(request)
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      fs.mkdirSync(screenshotDirectory, { recursive: true })

      const screens = [
        { name: 'trang-chu', url: '/', ready: page.getByRole('link', { name: 'Khám phá ngay' }) },
        { name: 'danh-sach-dia-diem', url: '/destinations', ready: resultCount(page) },
        { name: 'chi-tiet-dia-diem', url: `/destinations/${destinations[0].DD_MA}`, ready: page.getByRole('heading', { level: 1 }) },
        { name: 'dang-nhap', url: '/login', ready: page.getByRole('heading', { name: 'Đăng nhập' }) },
        { name: 'dang-ky', url: '/register', ready: page.getByRole('heading', { name: 'Tạo tài khoản' }) },
      ]

      for (const screen of screens) {
        await page.goto(screen.url)
        await expect(screen.ready).toBeVisible()
        await scrollThrough(page)
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow, `${screen.name} tràn ngang ${overflow}px`).toBeLessThanOrEqual(1)
        await page.screenshot({ path: path.join(screenshotDirectory, `${viewport.name}-${screen.name}.jpg`), fullPage: true, type: 'jpeg', quality: 80 })
      }

      await login(page, T48_ACCOUNTS.user)
      await expect(page).toHaveURL(/\/$/)
      await page.goto('/account')
      await expect(page.getByRole('heading', { name: 'Tài khoản của tôi' })).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `ho-so tràn ngang ${overflow}px`).toBeLessThanOrEqual(1)
      await page.screenshot({ path: path.join(screenshotDirectory, `${viewport.name}-ho-so.jpg`), fullPage: true, type: 'jpeg', quality: 80 })
    })

    test(`màn Admin quản lý địa điểm (T42) ở ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      fs.mkdirSync(screenshotDirectory, { recursive: true })
      await login(page, T48_ACCOUNTS.admin)
      await expect(page).toHaveURL(/\/admin/)
      await page.goto('/admin/destinations')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.locator('.ant-table-row').first()).toBeVisible()
      await scrollThrough(page)
      // Bảng Admin được phép cuộn ngang bên trong khung bảng, nhưng cả trang không được tràn.
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `admin-dia-diem tràn ngang ${overflow}px`).toBeLessThanOrEqual(1)
      await page.screenshot({ path: path.join(screenshotDirectory, `${viewport.name}-admin-dia-diem.jpg`), fullPage: true, type: 'jpeg', quality: 80 })
    })
  }
})
