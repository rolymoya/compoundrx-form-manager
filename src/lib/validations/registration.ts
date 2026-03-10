import { z } from 'zod'

export const registrationSchema = z
  .object({
    full_name: z.string().min(1, 'Full name is required'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirm_password: z.string(),
    pharmacy_name: z.string().min(1, 'Pharmacy name is required'),
    pharmacy_address: z.string().min(1, 'Pharmacy address is required'),
    phone: z.string().min(10, 'Please enter a valid phone number'),
    npi_number: z
      .string()
      .length(10, 'NPI number must be exactly 10 digits')
      .regex(/^\d{10}$/, 'NPI number must contain only digits'),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: "Passwords don't match",
    path: ['confirm_password'],
  })

export type RegistrationInput = z.infer<typeof registrationSchema>
