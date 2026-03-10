'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { inviteSchema } from '@/lib/validations/auth'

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
