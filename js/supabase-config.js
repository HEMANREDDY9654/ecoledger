import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://dyxodzoudobzzmpaabwd.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR5eG9kem91ZG9ienptcGFhYndkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI1MDMwNjIsImV4cCI6MjA4ODA3OTA2Mn0.14p2DTh_-ZjZVAzqyGBY1irPcI_wG21lwwcMW9ZfYBs';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
