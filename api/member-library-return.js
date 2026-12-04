// PayPro posts the receipt fields to the configured fulfilled-return URL.
// Fulfillment belongs exclusively to authenticated IPN processing; never trust
// or reflect return parameters, log personal data, or emit advertising events.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  }
  res.setHeader('Location', 'https://members.flexiblest.com/library');
  return res.status(303).end();
}
