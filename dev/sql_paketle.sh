#!/bin/sh
# supabase/guncelle.sql (veriyi korur) ve kurulum.sql (sıfırdan) dosyalarını parçalardan üretir.
cd "$(dirname "$0")/../supabase"
{ echo "-- Kasaba Oyunu — KURAL GÜNCELLEMESİ. Oyun verisini silmez. Supabase > SQL Editor'e yapıştır > Run."; cat 00_sema_ek.sql 02_kurallar.sql 03_api.sql 04_gecis.sql; } > guncelle.sql
{ echo "-- Kasaba Oyunu — İLK KURULUM (tablolar + kurallar). Supabase > SQL Editor'e yapıştır > Run."
  echo "-- UYARI: Tekrar çalıştırmak tüm oyun verisini siler. Güncellemeler için guncelle.sql kullanılır."
  cat 01_tablolar.sql 00_sema_ek.sql 02_kurallar.sql 03_api.sql 04_gecis.sql; } > kurulum.sql
