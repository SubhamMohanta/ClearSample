"use client";

import { Description, FieldError, Input, Label, TextArea, TextField } from "@heroui/react";
import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { type Control, Controller, type FieldPath, type FieldValues } from "react-hook-form";

type FormTextFieldProps<TValues extends FieldValues, TContext, TOutput extends FieldValues> = {
  control: Control<TValues, TContext, TOutput>;
  name: FieldPath<TValues>;
  label: string;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  placeholder?: string;
  description?: string;
  /** Renders a multi-line TextArea with this many visible rows. */
  rows?: number;
};

/**
 * A HeroUI TextField driven by react-hook-form.
 *
 * react-hook-form owns the value and the validation (via the zod schema);
 * HeroUI renders the label, input and error message. Accessibility comes from
 * that pairing:
 *   - React Aria sets aria-invalid on the input and points aria-describedby
 *     at the description and the error message.
 *   - react-hook-form holds the input's ref, so a failed submit moves focus
 *     to the first invalid field.
 *   - Password fields get a show/hide toggle, and nothing blocks pasting, so
 *     password managers work (WCAG 2.2 "Accessible Authentication").
 */
export function FormTextField<TValues extends FieldValues, TContext, TOutput extends FieldValues>({
  control,
  name,
  label,
  type = "text",
  autoComplete,
  placeholder,
  description,
  rows,
}: FormTextFieldProps<TValues, TContext, TOutput>) {
  const isPassword = type === "password";
  const [isRevealed, setRevealed] = useState(false);

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <TextField
          fullWidth
          name={field.name}
          type={isPassword && isRevealed ? "text" : type}
          value={field.value ?? ""}
          onChange={field.onChange}
          onBlur={field.onBlur}
          isInvalid={fieldState.invalid}
          validationBehavior="aria"
        >
          <Label>{label}</Label>
          {rows ? (
            <TextArea ref={field.ref} rows={rows} placeholder={placeholder} />
          ) : isPassword ? (
            <div className="relative">
              <Input
                ref={field.ref}
                fullWidth
                autoComplete={autoComplete}
                placeholder={placeholder}
                className="pe-12"
              />
              {/*
               * A toggle button: the label stays the same and aria-pressed
               * reports whether the password is currently shown.
               */}
              <button
                type="button"
                aria-pressed={isRevealed}
                aria-label={`Show ${label.toLowerCase()}`}
                onClick={() => setRevealed((value) => !value)}
                className="absolute inset-y-0 end-0 flex w-11 items-center justify-center text-muted outline-none hover:text-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset"
              >
                {isRevealed ? (
                  <EyeOff aria-hidden="true" className="size-4" />
                ) : (
                  <Eye aria-hidden="true" className="size-4" />
                )}
              </button>
            </div>
          ) : (
            <Input ref={field.ref} autoComplete={autoComplete} placeholder={placeholder} />
          )}
          {description ? <Description>{description}</Description> : null}
          <FieldError>{fieldState.error?.message}</FieldError>
        </TextField>
      )}
    />
  );
}
