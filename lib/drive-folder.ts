// Adayın Drive klasörünü açtırır; klasör linkini adaya işlev kendisi yazar.

import { createClient } from '@/lib/supabase/client'

/** Klasör adayda kayıtlıysa true. İşlev klasörü açıp yine de hata dönebildiği için hatada son sözü adayın kaydı söyler. */
export async function createDriveFolder(candidateId: number, fullName: string): Promise<boolean> {
  const sb = createClient()
  const { error } = await sb.functions.invoke('create-drive-folder', { body: { candidate_id: candidateId, full_name: fullName } })
  if (!error) return true
  const status = (error as { context?: { status?: number } }).context?.status
  console.warn('create-drive-folder', error.name, status ?? '', error.message)
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise(r => setTimeout(r, 1500))
    const { data } = await sb.from('candidates').select('documents_url').eq('id', candidateId).maybeSingle()
    if (data?.documents_url) return true
  }
  return false
}
