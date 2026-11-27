export async function loadTeamAuthors(db) {
  const {rows} = await db.query(`
    SELECT author_subject AS subject, nickname AS name FROM treasury.treasury_user_profile
    UNION ALL
    SELECT subject, NULL FROM treasury.workspace_member WHERE enabled
    UNION ALL
    SELECT redeemed_by, display_name FROM treasury.workspace_invite
    WHERE redeemed_by IS NOT NULL AND display_name IS NOT NULL
  `);
  const names = new Map(rows.filter(({name})=>name).map(({subject, name}) => [subject, name]));
  if (process.env.TREASURY_ADMIN_SUBJECT) {
    names.set(process.env.TREASURY_ADMIN_SUBJECT, 'Matteo');
  }
  const author=subject => subject
    ? {id: subject, name: names.get(subject) || 'Member ' + subject.slice(0, 8)}
    : {id: '', name: 'Treasury'};
  author.directory=[...new Set([...names.keys(),...rows.map(row=>row.subject)])].map(author);
  return author;
}
