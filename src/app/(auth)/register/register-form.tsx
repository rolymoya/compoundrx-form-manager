'use client'

import { useActionState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { completeRegistration } from '@/actions/prescribers'
import {
  registrationSchema,
  type RegistrationInput,
} from '@/lib/validations/registration'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

export default function RegisterForm() {
  const [state, formAction, isPending] = useActionState(
    async (_prev: { error?: string } | null, formData: FormData) => {
      return await completeRegistration(formData)
    },
    null
  )

  const {
    register,
    formState: { errors },
  } = useForm<RegistrationInput>({
    resolver: zodResolver(registrationSchema),
    mode: 'onBlur',
  })

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-8">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle className="text-center text-2xl">
            Complete Registration
          </CardTitle>
          <CardDescription className="text-center">
            Set your password and provide your pharmacy information
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={formAction} className="space-y-6">
            {/* Account Section */}
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Account</h3>

              <div className="space-y-2">
                <Label htmlFor="full_name">Full Name</Label>
                <Input
                  id="full_name"
                  placeholder="Dr. Jane Smith"
                  {...register('full_name')}
                />
                {errors.full_name && (
                  <p className="text-sm text-destructive">
                    {errors.full_name.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="At least 8 characters"
                  {...register('password')}
                />
                {errors.password && (
                  <p className="text-sm text-destructive">
                    {errors.password.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="confirm_password">Confirm Password</Label>
                <Input
                  id="confirm_password"
                  type="password"
                  placeholder="Re-enter your password"
                  {...register('confirm_password')}
                />
                {errors.confirm_password && (
                  <p className="text-sm text-destructive">
                    {errors.confirm_password.message}
                  </p>
                )}
              </div>
            </div>

            {/* Pharmacy Section */}
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Pharmacy Information</h3>

              <div className="space-y-2">
                <Label htmlFor="pharmacy_name">Pharmacy Name</Label>
                <Input
                  id="pharmacy_name"
                  placeholder="Acme Pharmacy"
                  {...register('pharmacy_name')}
                />
                {errors.pharmacy_name && (
                  <p className="text-sm text-destructive">
                    {errors.pharmacy_name.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="pharmacy_address">Pharmacy Address</Label>
                <Textarea
                  id="pharmacy_address"
                  placeholder="123 Main St, Suite 100, City, State ZIP"
                  {...register('pharmacy_address')}
                />
                {errors.pharmacy_address && (
                  <p className="text-sm text-destructive">
                    {errors.pharmacy_address.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="phone">Phone Number</Label>
                <Input
                  id="phone"
                  type="tel"
                  placeholder="(555) 123-4567"
                  {...register('phone')}
                />
                {errors.phone && (
                  <p className="text-sm text-destructive">
                    {errors.phone.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="npi_number">NPI Number</Label>
                <Input
                  id="npi_number"
                  maxLength={10}
                  pattern="\d*"
                  placeholder="1234567890"
                  {...register('npi_number')}
                />
                {errors.npi_number && (
                  <p className="text-sm text-destructive">
                    {errors.npi_number.message}
                  </p>
                )}
              </div>
            </div>

            {state?.error && (
              <p className="text-sm text-destructive">{state.error}</p>
            )}

            <Button type="submit" className="w-full" disabled={isPending}>
              {isPending ? 'Completing Registration...' : 'Complete Registration'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
