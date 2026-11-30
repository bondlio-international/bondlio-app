# Bondlio — Yeni Nesil Panel (Taslak v1)

**Stack:** Next.js App Router + Supabase + TanStack Table + Tailwind + Lucide + TypeScript (SMT ile aynı)
**Yedek:** `D:\Bondlio Documents\supabase-yedek-2026-12-01` (her fazdan önce yenisi alınır)

> **Ana fikir:** Sistem, işverenin talebine bakıp aday havuzundan **kendisi aday önerir**.
> Kullanıcı önerilenlerden seçer, sınırsız sayıda adayı talebe ekler, her adayın sonucunu (gönderildi, görüşme, reddedildi…) not ile takip eder.
> Tüm tasarım bu akışın etrafında kurulur.

---

## 1. Ana Akış

```
İşveren (kart)
  └─ Talep (iş tanımı: hizmet, uyruk, dil, yaş, maaş, sigara, evcil hayvan…)
       ├─ 🤖 Önerilen adaylar  ← sistem hesaplar, uygunluk % ile sıralar
       └─ Aday hunisi (sınırsız)
            Önerildi → Ön elemede → İşverene gönderildi → Görüşme → Kabul ✅
                                                       ↘ Reddedildi ❌ (sebep + not)
                                                       ↘ Geri çekildi
       Kabul edilen aday → 🟢 Yerleşme (Placement)
            ├─ Bondlio ücreti → taksitler → tahsilat
            ├─ Aracı komisyonları (işveren tarafı + aday tarafı) → ödemeler
            └─ Takip: 1. hafta · 1. ay · 3. ay (lamba) → Devam ediyor / Bitti (sebep)
```

**Bugünkü sorun:** talepte 3 sabit "önerilen aday" alanı var; adaylar elle tek tek seçiliyor, sonuç tutulmuyor.
**Yeni:** talep başına sınırsız aday, her birinin aşaması, sonucu ve notu. Adaya tıklayınca kartına gider (SMT gibi).

---

## 2. Eşleştirme Motoru (kalp)

Talep açılınca / güncellenince, havuzdaki her aday için iki tür kontrol:

| Tür | Kriter | Sonuç |
|---|---|---|
| **Kesin filtre** | Kara listede değil · Müsait (In Pool / Unavailable değil) · Hizmet/beceri uyuyor | Uymayan listeye girmez |
| **Puan** | Uyruk · Dil · Din · Yaş aralığı · Maaş beklentisi ≤ bütçe · Legal şartı · Sigara/Alkol · Evcil hayvan · Yüzme · Çalışma tipi (yatılı/gündüzlü) · Şehir veya taşınmaya uygun · Başlama tarihi | Her kriter 🟢/🟠/🔴 lamba, toplam **% uygunluk** |

- Liste **% uygunluğa** göre sıralanır, her satırda kriter lambaları (üzerine gelince "Sigara içiyor — işveren istemiyor" gibi tooltip).
- Tek tıkla "Huniye ekle". Daha önce bu talepte reddedilen aday tekrar önerilmez.
- Aday kartında ters yön: **"Bu adaya uygun açık talepler"**.
- Kural ağırlıkları Admin'den ayarlanabilir (ikinci aşama).

---

## 3. Sayfalar ve Menü

Sol menü gruplu hale gelir (daraltılabilir kalır). Sağ üstte giriş yapan kişi: ad, rol, (ileride profil sayfası; şifre değişimi şimdilik yok).

| Grup | Sayfa | Pastel renk (korunur) |
|---|---|---|
| **Çalışma** | Dashboard | — |
| | Takvim ⭐ yeni | — |
| | Talepler (huni) | `#e9fdfd` |
| **Kişiler** | İşverenler | `#f7ede4` |
| | Adaylar | `#d7f5ee` |
| | Aracılar | `#d9d3f1` |
| **Para** *(agent göremez)* | Yerleşmeler & Gelir | `#bce5f0` / `#caf3dd` |
| | Giderler (bağımsız) | `#ffccd3` |
| | Aracı Ödemeleri ⭐ yeni | `#d9d3f1` |
| **İçerik** | İş İlanları (otomatik) | — |
| | Raporlar | — |
| **Ayarlar** | Admin (lookup, kurlar, kullanıcılar, Google Calendar) | — |

### 3.1 Dashboard
- **Bugün / Bu hafta:** görüşmeler, takip aramaları, vadesi gelen taksitler, alarm saatleri → kırmızı/turuncu ikaz.
- **Huni özeti:** aşama aşama kaç talep var (progress çubukları), en eski bekleyen talepler.
- **Para birimi bazında kartlar (SMT):** Beklenen · Tahsil edilen · **Tahsil edilecek** (en önemli) · Aracılara borç · Gider · Net. Altında kur tablosuyla "toplam TRY / USD / EUR karşılığı".
- Agent rolü para kartlarını hiç görmez.

### 3.2 İşverenler — liste + kart
- Liste bugünkü gibi **tek hücrede çok satırlı, ikonik**: ad + tel + mail · ülke/şehir/semt + yaş · çocuk/yaşları · kaynak · ⭐ · aracı rozeti · aktif talep sayısı + aşama çubuğu · ⚠️ kara liste · ℹ️ not · 📁 Drive.
- **İşveren kartı (detay sayfası, sekmeli):** Genel · Talepler (huni) · Yerleşmeler · Ödemeler/taksitler · Notlar & geçmiş.

### 3.3 Adaylar — liste + kart
- Mevcut ikon dili korunur ve genişler: 🚭 sigara · 🍷 alkol · 🏊 yüzme · 🐾 evcil hayvan · ✨ dövme · ↗️ taşınabilir — yanık/sönük lamba + tooltip.
- **Legal durum renk kodlu daire:** 🟢 Tamamen yasal / çalışma izni · 🟠 İşlemde / af başvurusu · 🔴 Yasal değil.
- ⚠️ Kara liste ünlemi her yerde (liste, huni, öneriler, kart başlığı).
- **Aday kartı:** Genel · Uygun açık talepler · Gönderildiği talepler ve sonuçları · Yerleşme geçmişi · Belgeler (Drive) · Notlar.

### 3.4 Aracılar
- Aracı **hem işveren hem aday getirebilir**: kartta iki ayrı bölüm, listede iki rozet (🏢 3 işveren · 👤 12 aday).
- İşveren/aday kaydında "getiren aracı" alanı; yerleşmede oranlar otomatik gelir (değiştirilebilir).
- **Aracı ödemeleri:** her yerleşmeden doğan komisyon, ödenen, kalan — para birimi bazında. Aracı kartında ve Para menüsünde görünür.

### 3.5 Talepler (huni / CRM)
- Aşamalar **progress çubuğu** olarak: Yeni → Talep alındı → Aday aranıyor → Aday gönderildi → Görüşme → Anlaşıldı → Sözleşme → Yerleşti. Kayıp: Enerji uymadı / Vazgeçti (gri, sebep zorunlu).
- Liste görünümü + istenirse **pano (kanban)** görünümü.
- Talep detayında: kriterler · 🤖 önerilenler · aday hunisi (sınırsız, sonuç + not) · alarm tarih/saat · iş ilanı oluştur.

### 3.6 Yerleşmeler & Gelir (başarılı eşleşme)
Kabul edilen aday otomatik yerleşme kaydı açar:
- Başlangıç, maaş, Bondlio ücreti, para birimi, işveren/aday tarafı aracı + oran.
- **Takip lambaları:** 1. hafta · 1. ay · 3. ay (yaklaşınca takvime düşer, yapılınca yanar).
- **Durum:** Devam ediyor 🟢 · Tehlikede 🟠 · Bitti (sözleşme bitti / çalışan / işveren kaynaklı) · Kaçtı 🔴.
- **Garanti / yenisini verme:** ayrılırsa "değişim talebi" tek tıkla aynı işverene yeni talep açar.
- **Taksitler:** 6 sabit sütun yerine **sınırsız taksit** tablosu: tutar · vade · ödendi mi · ödeme tarihi · hesap. "3 eşit taksit" butonu ile otomatik bölme. Vadesi geçen kırmızı.
- Gelir sayfası bu kayıtlardan **otomatik** oluşur (SMT gibi); ayrıca yerleşmeye bağlı olmayan "diğer gelir" girilebilir.

### 3.7 Giderler — bağımsız kalır, aracı ödemeleri buradan ayrışır.

### 3.8 Takvim ⭐
- Kendi kayıtlarımız: "Ahmet Bey ile 14:00 görüşme" gibi etkinlik (işveren/aday/talep bağlantılı).
- Otomatik düşenler: görüşmeler, takip aramaları, taksit vadeleri, talep alarmları, adayın müsait olacağı tarih.
- Dashboard ve üst çubukta ikaz (zil).
- **Google Calendar senkronu** (SMT'deki servis hesabı yöntemi) → bildirimler telefona Google'dan gelir.

### 3.9 İş İlanları
Mevcut tasarım korunur (JPG indirme). Talep kaydedilince ilan otomatik hazır olur; talep detayından tek tıkla açılır. Öneri: aynı ilanın kare (Instagram) ve dikey (Story/WhatsApp) iki boyutu.

### 3.10 Admin — mevcut yapı korunur + Kurlar (SMT) + kullanıcı rolleri + Google Calendar ayarı.

---

## 4. Yetkiler

| | Admin | Personel | Agent |
|---|---|---|---|
| İşveren / Aday / Talep / Huni | ✅ | ✅ | ✅ (sadece görme/ekleme?) |
| Ücret, gelir, taksit, gider, komisyon | ✅ | ✅ | ❌ hiç görmez |
| Admin, silme | ✅ | ❌ | ❌ |

> ⚠️ **Bugünkü güvenlik açığı:** veritabanında her tabloda "authenticated full access" kuralı var. Yani agent'lar arayüzde görmese bile gelir/gider verisine teknik olarak erişebiliyor. Faz 0'da veritabanı seviyesinde kapatılır.

---

## 5. Veritabanı Değişiklikleri (eklemeli, geri dönülebilir)

| Yeni / değişen | Amaç |
|---|---|
| `lookups` (tek tablo, `parent_id` ile ülke → şehir, `name_tr`/`name_en`, `color`) | 18 ayrı lookup tablosu yerine; elle yazım biter |
| Kayıtlarda `*_id` sütunları | İsim yerine ID saklanır; eski metin sütunları bir süre silinmez |
| `request_candidates` | Talep ↔ aday hunisi: aşama, sonuç, red sebebi, not, tarih (sınırsız) |
| `placements` (mevcut `matches` evrilir) | Yerleşme, takip lambaları, durum |
| `installments` | Sınırsız taksit (mevcut `installment_1..6` buraya taşınır) |
| `agent_payments` | Aracıya yapılan ödemeler |
| `exchange_rates` | Kurlar (SMT) |
| `events` | Takvim + Google senkronu |
| `notes` | Kişi/talep bazında not geçmişi |
| `agents.brings_employers / brings_candidates`, `employers.agent_id`, `candidates.agent_id` | Aracının iki yönlü rolü |

Veri temizliği: legal durumdaki karışık yazımlar ("Tamamen Yasal", "Çalışma İzni Var"…), `Filipinler / Philippines` gibi değerler, elle yazılmış şehirler (Manila, Cebu, Davao…) doğru lookup'a bağlanır. Mevcut 3 önerilen aday → huniye, taksitler → yeni tabloya taşınır.

---

## 6. Faz Planı

| Faz | İçerik |
|---|---|
| **0** | Güvenlik: agent'ın para verisini veritabanı seviyesinde görememesi |
| **1** | Altyapı: tek lookups + ülke→şehir, ortak UI bileşenleri, yeni menü + sağ üst kullanıcı, TR/EN |
| **2** | Kişi kartları: İşveren / Aday / Aracı liste + detay sayfaları, legal renkleri, ikonlar |
| **3** | Talepler + eşleştirme motoru + sınırsız aday hunisi + progress aşamalar |
| **4** | Yerleşmeler + sınırsız taksit + aracı komisyon/ödemeleri + kurlar + dashboard kartları |
| **5** | Takvim + ikazlar + Google Calendar senkronu |
| **6** | İş ilanları otomasyonu + raporlar |

Her faz: yedek → SQL'i göster, onay al → uygula → yerelde test → commit.

---

## 7. Kararlar (2026-12-01)
1. **Agent** tüm adayları, işverenleri, talepleri görür (birlikte çalışılıyor). Para tarafını (ücret, gelir, taksit, gider, komisyon) görmez.
2. **Personel** rolü eklenir: para tarafını görür, Admin sayfasına giremez, silme yapamaz.
3. **Ücret işverenden** alınır. Taksitler işverene bağlıdır.
4. **3 ay garanti:** yerleşmeden sonraki 3 ay içinde aday ayrılırsa ücretsiz yenisi verilir. Yerleşme kartında garanti bitiş tarihi + geri sayım; garanti içindeyken "değişim talebi" ücretsiz açılır.
5. **Eşleştirmede tek kesin şart:** aday şu an **yerleşmiş (çalışıyor) olmamalı** (+ kara listede olmamalı). Legal durum dahil diğer her şey **puan**dır; bazı işverenler illegal aday da isteyebilir, bu yüzden talepte legal tercihi "Farketmez / Legal olsun / Illegal olabilir" olarak seçilir.
6. **Google Calendar:** tek ortak **Bondlio** takvimi.
