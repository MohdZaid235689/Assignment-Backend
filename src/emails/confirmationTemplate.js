const escapeHtml = (value) => {
  return String(value ?? '').replace(/[&<>"']/g, (char) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
  });
};

function venueLabel(event) {
  if (event.mode === 'online') {
    return 'Online event';
  }
  const seen = new Set();

  return (
    [event.venue?.name, event.venue?.address, event.venue?.city]
      .filter(Boolean)
      .flatMap((part) => {
        return part.split(',');
      })
      .map((part) => {
        return part.trim();
      })
      .filter((part) => {
        const key = part.toLowerCase();
        if (!part || seen.has(key)) {
          return false;
        }
        seen.add(key);

        return true;
      })
      .join(', ') || 'Location to be announced'
  );
}

export function confirmationMessage(registration, event, siteUrl) {
  const date = event.date ? new Date(event.date) : null;
  const dateLabel =
    date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'Asia/Kolkata',
        })
      : 'Date to be announced';
  const time = [event.startTime, event.endTime].filter(Boolean).join(' – ');
  const location = venueLabel(event);
  const reference = registration.registrationId;
  const ticket = registration.ticketCategoryName || 'General';
  const url = new URL(
    `/event/${encodeURIComponent(event.slug)}/confirmation/${encodeURIComponent(reference)}`,
    siteUrl,
  ).href;
  const subject = `Registration confirmed · ${String(event.name).replace(/[\r\n]/g, ' ')}`;
  const text = [
    `Gatherly`,
    `Registration confirmed`,
    '',
    `Your place at ${event.name} is confirmed.`,
    '',
    `Date: ${dateLabel}${time ? ' · ' + time + ' IST' : ''}`,
    `Venue: ${location}`,
    `Ticket: ${ticket} · Free admission`,
    `Registration ID: ${reference}`,
    '',
    `View confirmation: ${url}`,
    `Open the link in the browser you used to register.`,
    `Keep this email for your records.`,
    '',
    `Gatherly · Event registration`,
  ].join('\n');
  const html = /* HTML */ `<!doctype html>
    <html lang="en">
      <head>
        <meta
          name="viewport"
          content="width=device-width,initial-scale=1"
        />
        <meta charset="utf-8" />
        <title>Registration confirmed</title>
      </head>
      <body
        style="
margin: 0;
background: #f3f5f6;
color: #213344;
font-family: Arial,sans-serif;
"
      >
        <div
          style="
display: none;
max-height: 0;
overflow: hidden;
"
        >
          Your free event registration is confirmed. Keep your registration ID for entry.
        </div>
        <table
          role="presentation"
          width="100%"
          cellspacing="0"
          cellpadding="0"
          style="background:#f3f5f6"
        >
          <tr>
            <td style="padding:28px 14px">
              <table
                role="presentation"
                width="100%"
                cellspacing="0"
                cellpadding="0"
                style="
max-width: 600px;
margin: auto;
"
              >
                <tr>
                  <td
                    style="
padding: 10px 0 22px;
font-size: 22px;
font-weight: bold;
color: #31536f;
"
                  >
                    Gatherly
                  </td>
                </tr>
                <tr>
                  <td
                    style="
background: #f8fafb;
border: 1px solid #d2dbe1;
border-top: 4px solid #31536f;
padding: 32px 26px;
"
                  >
                    <p
                      style="
font-size: 11px;
letter-spacing: 2px;
color: #31536f;
margin: 0 0 18px;
"
                    >
                      REGISTRATION CONFIRMED
                    </p>
                    <h1
                      style="
font-size: 28px;
line-height: 1.3;
font-weight: normal;
margin: 0 0 16px;
"
                    >
                      Your place is reserved.
                    </h1>
                    <p
                      style="
font-size: 15px;
line-height: 1.8;
color: #526574;
"
                    >
                      You’re registered for
                      <strong style="color:#213344">${escapeHtml(event.name)}</strong>.
                      Here are the details to keep handy.
                    </p>
                    <table
                      role="presentation"
                      width="100%"
                      cellspacing="0"
                      cellpadding="0"
                      style="
margin-top: 24px;
font-size: 14px;
line-height: 1.8;
"
                    >
                      <tr>
                        <td
                          style="
padding: 12px 0;
border-top: 1px solid #d2dbe1;
color: #526574;
width: 85px;
vertical-align: top;
"
                        >
                          When
                        </td>
                        <td
                          style="
padding: 12px 0;
border-top: 1px solid #d2dbe1;
"
                        >
                          ${escapeHtml(dateLabel)}${time ? `<br>${escapeHtml(time)} IST` : ''}
                        </td>
                      </tr>
                      <tr>
                        <td
                          style="
padding: 12px 0;
border-top: 1px solid #d2dbe1;
color: #526574;
vertical-align: top;
"
                        >
                          Where
                        </td>
                        <td
                          style="
padding: 12px 0;
border-top: 1px solid #d2dbe1;
"
                        >
                          ${escapeHtml(location)}
                        </td>
                      </tr>
                      <tr>
                        <td
                          style="
padding: 12px 0;
border-top: 1px solid #d2dbe1;
color: #526574;
vertical-align: top;
"
                        >
                          Ticket
                        </td>
                        <td
                          style="
padding: 12px 0;
border-top: 1px solid #d2dbe1;
"
                        >
                          ${escapeHtml(ticket)}<br /><span style="color:#526574"
                            >Free admission</span
                          >
                        </td>
                      </tr>
                    </table>
                    <div
                      style="
background: #e9eef1;
border: 1px solid #d2dbe1;
margin: 24px 0;
padding: 18px;
"
                    >
                      <p
                        style="
font-size: 10px;
letter-spacing: 1px;
margin: 0 0 8px;
color: #526574;
"
                      >
                        REGISTRATION ID
                      </p>
                      <strong
                        style="
font-family: monospace;
font-size: 18px;
overflow-wrap: anywhere;
"
                        >${escapeHtml(reference)}</strong
                      >
                    </div>
                    <p style="margin:26px 0">
                      <a
                        href="${escapeHtml(url)}"
                        style="
display: inline-block;
background: #31536f;
color: #f8fafb;
text-decoration: none;
padding: 14px 22px;
font-size: 14px;
font-weight: bold;
"
                        >View confirmation →</a
                      >
                    </p>
                    <p
                      style="
font-size: 12px;
line-height: 1.8;
color: #526574;
"
                    >
                      Open the confirmation in the browser you used to register. Keep this
                      email and registration ID for your records.
                    </p>
                  </td>
                </tr>
                <tr>
                  <td
                    style="
padding: 20px 0;
font-size: 11px;
line-height: 1.8;
color: #526574;
"
                  >
                    Gatherly · Event registration<br />This confirmation relates to a
                    registration you submitted.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>`;

  return { subject, text, html };
}
