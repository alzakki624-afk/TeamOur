import { catalog, requestAdvice } from '../server/dattio.mjs'
try {
  const check = await catalog()
  console.log(JSON.stringify(check, null, 2))
  if (process.argv.includes('--run')) {
    const name = process.argv[process.argv.indexOf('--run') + 1]
    if (!check.models.some((entry) => entry.name === name && entry.id)) throw Error()
    const result = await requestAdvice(
      'Jumlah tugas proyek contoh saat ini per status {"total":12,"selesai":3,"terhambat":1,"ditinjau":1,"revisi":1}',
      { name },
    )
    console.log(result.text)
  }
} catch {
  console.error(
    'Pemeriksaan dihentikan. Periksa jaringan dan katalog. Untuk --run, berikan nama model yang tersedia dan atur DATTIO_API_KEY di proses Node.',
  )
  process.exitCode = 1
}
