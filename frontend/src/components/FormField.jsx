import { Form, Input } from 'antd'

export default function FormField({
  name,
  label,
  required = false,
  rules = [],
  type = 'text',
  normalize,
  dependencies,
  ...inputProps
}) {
  const FieldInput = type === 'password' ? Input.Password : Input
  const fieldRules = required
    ? [{ required: true, message: `Vui lòng nhập ${label.toLowerCase()}` }, ...rules]
    : rules

  return (
    <Form.Item
      label={label}
      name={name}
      rules={fieldRules}
      required={required}
      normalize={normalize}
      dependencies={dependencies}
    >
      <FieldInput {...inputProps} />
    </Form.Item>
  )
}
