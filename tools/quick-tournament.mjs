// Run the same policy as the browser with a small sample of adjacent matches.
process.argv.push('--pilot');
if(!process.argv.includes('--validation'))process.argv.push('--validation','2');
if(!process.argv.includes('--out'))process.argv.push('--out','fairy-tuning-pilot');
await import('./calibrate.mjs');
