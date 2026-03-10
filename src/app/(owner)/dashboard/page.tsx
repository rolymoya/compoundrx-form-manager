'use client'

import { useActionState } from 'react'
import { signOut } from '@/actions/auth'
import { invitePrescriber } from '@/actions/prescribers'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

function InviteForm() {
  const [state, formAction, pending] = useActionState(
    async (_prev: { error?: string; success?: boolean } | null, formData: FormData) => {
      return await invitePrescriber(formData)
    },
    null
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Invite Prescriber</CardTitle>
        <CardDescription>Send an invite link to a prescriber via email.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Prescriber Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              placeholder="prescriber@example.com"
              required
            />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? 'Sending...' : 'Send Invite'}
          </Button>
          {state?.error && (
            <p className="text-sm text-destructive">{state.error}</p>
          )}
          {state?.success && (
            <p className="text-sm text-green-600">Invite sent successfully!</p>
          )}
        </form>
      </CardContent>
    </Card>
  )
}

export default function DashboardPage() {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-8 gap-8">
      <div className="w-full max-w-md flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <form action={signOut}>
            <Button variant="outline" type="submit">
              Sign Out
            </Button>
          </form>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Welcome, owner</CardTitle>
            <CardDescription>
              Manage your forms and prescribers here.
            </CardDescription>
          </CardHeader>
        </Card>

        <InviteForm />
      </div>
    </div>
  )
}
