-- Change only the published URL for each existing document.
UPDATE member_terms
SET content_url = replace(content_url, 'https://bbangho-server.duckdns.org/', 'https://weather-talk.shop/')
WHERE content_url IN (
    'https://bbangho-server.duckdns.org/legal/terms',
    'https://bbangho-server.duckdns.org/legal/privacy',
    'https://bbangho-server.duckdns.org/legal/terms-google',
    'https://bbangho-server.duckdns.org/legal/privacy-google'
);
