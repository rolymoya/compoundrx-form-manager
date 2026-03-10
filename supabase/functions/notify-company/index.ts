const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders })
  }

  try {
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
    const COMPANY_NOTIFICATION_EMAIL = Deno.env.get(
      'COMPANY_NOTIFICATION_EMAIL'
    )

    if (!RESEND_API_KEY || !COMPANY_NOTIFICATION_EMAIL) {
      return new Response(
        JSON.stringify({
          error:
            'Missing RESEND_API_KEY or COMPANY_NOTIFICATION_EMAIL environment variable',
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const {
      prescriber_name,
      prescriber_email,
      pharmacy_name,
      pharmacy_address,
      phone,
      npi_number,
    } = await req.json()

    const registeredAt = new Date().toISOString()

    const emailHtml = `
      <h2>New Prescriber Registration</h2>
      <p>A new prescriber has completed registration on CompoundRx.</p>

      <h3>Prescriber Details</h3>
      <table style="border-collapse: collapse; width: 100%; max-width: 500px;">
        <tr>
          <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Name</td>
          <td style="padding: 8px; border: 1px solid #ddd;">${prescriber_name}</td>
        </tr>
        <tr>
          <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Email</td>
          <td style="padding: 8px; border: 1px solid #ddd;">${prescriber_email}</td>
        </tr>
        <tr>
          <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">NPI Number</td>
          <td style="padding: 8px; border: 1px solid #ddd;">${npi_number}</td>
        </tr>
      </table>

      <h3>Pharmacy Details</h3>
      <table style="border-collapse: collapse; width: 100%; max-width: 500px;">
        <tr>
          <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Pharmacy Name</td>
          <td style="padding: 8px; border: 1px solid #ddd;">${pharmacy_name}</td>
        </tr>
        <tr>
          <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Address</td>
          <td style="padding: 8px; border: 1px solid #ddd;">${pharmacy_address}</td>
        </tr>
        <tr>
          <td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Phone</td>
          <td style="padding: 8px; border: 1px solid #ddd;">${phone}</td>
        </tr>
      </table>

      <p style="margin-top: 16px; color: #666; font-size: 12px;">
        Registered at: ${registeredAt}
      </p>
    `

    const resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'CompoundRx <onboarding@resend.dev>',
        to: COMPANY_NOTIFICATION_EMAIL,
        subject: `New Prescriber Registration: ${prescriber_name}`,
        html: emailHtml,
      }),
    })

    if (!resendResponse.ok) {
      const errorData = await resendResponse.json()
      return new Response(
        JSON.stringify({ error: 'Failed to send email', details: errorData }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
