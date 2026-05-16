export function renderTemplate(template, variables) {
  let subject = template.subject_template;
  let body = template.body_template;
  for (const [key, value] of Object.entries(variables)) {
    const token = `{{${key}}}`;
    const str = value == null ? '' : String(value);
    subject = subject.split(token).join(str);
    body = body.split(token).join(str);
  }
  return { subject, body };
}

export function getTemplate(db, eventType) {
  return db.prepare(
    `SELECT event_type, subject_template, body_template
     FROM notification_template WHERE event_type = ?`,
  ).get(eventType);
}
