"use client";

import { Description, FieldError, Input, Label, TextField } from "@heroui/react";
import { type Control, Controller, type FieldPath, type FieldValues } from "react-hook-form";

type FormTextFieldProps<TValues extends FieldValues, TContext, TOutput extends FieldValues> = {
  control: Control<TValues, TContext, TOutput>;
  name: FieldPath<TValues>;
  label: string;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  placeholder?: string;
  description?: string;
};

/**
 * A HeroUI TextField driven by react-hook-form.
 *
 * react-hook-form owns the value and the validation (via the zod schema);
 * HeroUI renders the label, input and error message and wires up the
 * accessibility attributes (aria-invalid, aria-describedby).
 */
export function FormTextField<TValues extends FieldValues, TContext, TOutput extends FieldValues>({
  control,
  name,
  label,
  type = "text",
  autoComplete,
  placeholder,
  description,
}: FormTextFieldProps<TValues, TContext, TOutput>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <TextField
          fullWidth
          name={field.name}
          type={type}
          value={field.value ?? ""}
          onChange={field.onChange}
          onBlur={field.onBlur}
          isInvalid={fieldState.invalid}
          validationBehavior="aria"
        >
          <Label>{label}</Label>
          <Input ref={field.ref} autoComplete={autoComplete} placeholder={placeholder} />
          {description ? <Description>{description}</Description> : null}
          <FieldError>{fieldState.error?.message}</FieldError>
        </TextField>
      )}
    />
  );
}
