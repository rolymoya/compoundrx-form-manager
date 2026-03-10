'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { inviteSchema } from '@/lib/validations/auth'
import { registrationSchema } from '@/lib/validations/registration'

export async function invitePrescriber(formData: FormData) {
  const raw = {
    email: formData.get('email') as string,
  }

  const parsed = inviteSchema.safeParse(raw)
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message }
  }

  const { email } = parsed.data
  const adminClient = createAdminClient()

  const { error } = await adminClient.auth.admin.inviteUserByEmail(email, {
    data: { role: 'prescriber' },
    redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/confirm`,
  })

  if (error) {
    return { error: error.message }
  }

  return { success: true }
}

export async function completeRegistration(formData: FormData) {
  const raw = {
    full_name: formData.get('full_name') as string,
    password: formData.get('password') as string,
    confirm_password: formData.get('confirm_password') as string,
    pharmacy_name: formData.get('pharmacy_name') as string,
    pharmacy_address: formData.get('pharmacy_address') as string,
    phone: formData.get('phone') as string,
    npi_number: formData.get('npi_number') as string,
  }

  const parsed = registrationSchema.safeParse(raw)
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message }
  }

  const { full_name, password, pharmacy_name, pharmacy_address, phone, npi_number } =
    parsed.data

  const supabase = await createClient()

  // Set password and full_name on auth user
  const { error: passwordError } = await supabase.auth.updateUser({
    password,
    data: { full_name },
  })

  if (passwordError) {
    return { error: passwordError.message }
  }

  // Get current user
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (!user || userError) {
    return { error: 'Not authenticated' }
  }

  // Update profile with pharmacy info
  const { error: profileError } = await supabase
    .from('profiles')
    .update({
      full_name,
      pharmacy_name,
      pharmacy_address,
      phone,
      npi_number,
    })
    .eq('id', user.id)

  if (profileError) {
    return { error: profileError.message }
  }

  // Invoke notification edge function (non-blocking)
  try {
    await supabase.functions.invoke('notify-company', {
      body: {
        prescriber_name: full_name,
        prescriber_email: user.email,
        pharmacy_name,
        pharmacy_address,
        phone,
        npi_number,
      },
    })
  } catch (err) {
    console.error('Failed to send company notification:', err)
  }

  revalidatePath('/', 'layout')
  redirect('/forms')
}
