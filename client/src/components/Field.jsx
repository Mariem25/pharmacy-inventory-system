// Form fields and the useForm hook.
import { useState } from 'react';

// Label above the input, helper text and error message below it.
// The <label> wraps the input, so clicking the label focuses the field
// and screen readers read them together.
export function Field({ label, required, error, help, children }) {
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {required && ' *'}
      </span>
      {children}
      {help && !error && <span className="field-help">{help}</span>}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

// <TextField label="Email" type="email" required error={errors.email} {...field('email')} />
// With numeric, the keyboard on a phone shows digits and the text is right-aligned.
export function TextField({ label, required, error, help, numeric, className = '', ...inputProps }) {
  const classes = ['input', numeric && 'input-num', error && 'has-error', className].filter(Boolean).join(' ');
  return (
    <Field label={label} required={required} error={error} help={help}>
      <input
        className={classes}
        inputMode={numeric ? 'decimal' : undefined}
        aria-invalid={error ? 'true' : undefined}
        {...inputProps}
      />
    </Field>
  );
}

export function TextAreaField({ label, required, error, help, ...inputProps }) {
  return (
    <Field label={label} required={required} error={error} help={help}>
      <textarea className={`input ${error ? 'has-error' : ''}`} aria-invalid={error ? 'true' : undefined} {...inputProps} />
    </Field>
  );
}

// options: [{ value, label }]
export function SelectField({ label, required, error, help, options, placeholder, ...selectProps }) {
  return (
    <Field label={label} required={required} error={error} help={help}>
      <select className={`input ${error ? 'has-error' : ''}`} aria-invalid={error ? 'true' : undefined} {...selectProps}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

// Keeps the values of a form, the error under each field, and whether a
// submit is running.
//
//   const form = useForm({ email: '', password: '' });
//   <form onSubmit={form.submit(async (values) => { await api.post(...) })}>
//     <TextField label="Email" error={form.errors.email} {...form.field('email')} />
//
// If the server answers with a validation error, its `details`
// ({ email: 'Enter a valid email address.' }) land in form.errors, so each
// message appears under the right input. Any other error goes to form.error.
export function useForm(initialValues) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Props for one input: its name, its current value, and what to do on change.
  const field = (name) => ({
    name,
    value: values[name] ?? '',
    onChange: (event) => {
      const { type, checked, value } = event.target;
      setValues((previous) => ({ ...previous, [name]: type === 'checkbox' ? checked : value }));
    },
  });

  const submit = (action) => async (event) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrors({});
    setError('');
    try {
      await action(values);
    } catch (err) {
      const details = err.details || {};
      setErrors(details);
      // Show the general message only when no field explains the problem.
      setError(Object.keys(details).length > 0 ? '' : err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return { values, setValues, errors, error, submitting, field, submit };
}
