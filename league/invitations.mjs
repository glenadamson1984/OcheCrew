// Only the player's own private flags are readable. The rules check the pair.
export async function invitationAccess(read){
  try{
    const [admin,approved]=await Promise.all(['admins','approvals'].map(read))
    return admin?'admin':approved?'approved':'pending'
  }catch{return 'unknown'}
}
