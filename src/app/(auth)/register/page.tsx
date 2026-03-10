import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import RegisterForm from './register-form'

export default async function RegisterPage() {
  const supabase = await createClient()

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (!user || userError) {
    redirect('/login')
  }

  if (user.user_metadata?.role !== 'prescriber') {
    redirect('/dashboard')
  }

  // Check if already registered (pharmacy_name set)
  const { data: profile } = await supabase
    .from('profiles')
    .select('pharmacy_name')
    .eq('id', user.id)
    .single()

  if (profile?.pharmacy_name) {
    redirect('/forms')
  }

  return <RegisterForm />
}
