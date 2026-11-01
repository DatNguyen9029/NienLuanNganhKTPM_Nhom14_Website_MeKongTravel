import { Form, Input } from 'antd'

export default function FormField({
  name,
  label,
  required = false,
  rules = [],
  type = 'text',
  ...inputProps
}) {
  const FieldInput = type === 'password' ? Input.Password : Input
  const fieldRules = required
    ? [{ required: true, message: `Vui lòng nhập ${label.toLowerCase()}` }, ...rules]
    : rules

  return (
    <Form.Item label={label} name={name} rules={fieldRules} required={required}>
      <FieldInput {...inputProps} />
    </Form.Item>
  )
}
