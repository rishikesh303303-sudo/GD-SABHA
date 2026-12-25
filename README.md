# GD Sabha · React edition

## Windows par shuru karein

1. [Node.js 24](https://nodejs.org/) install karein. ZIP par right-click karke Extract All karein. VS Code mein GD-React folder kholein jisme package.json hai.
2. Terminal mein ye commands chalayein. PowerShell agar npm.ps1 block kare to npm ki jagah npm.cmd use karein.

```sh
npm ci
npm run setup
```

3. Project root mein bani .env file kholein. [Gemini key](https://aistudio.google.com/apikey) aur [Groq key](https://console.groq.com/keys) sirf us file mein paste karein. Keys kisi ko share na karein. Frontend mein VITE_ prefix na lagayein.

```dotenv
GEMINI_API_KEY=your_actual_gemini_key
GROQ_API_KEY=your_actual_groq_key
```

4. Save karke terminal mein `npm run dev` chalayein. [localhost:3000](http://localhost:3000) kholein. Server band karne ke liye Ctrl+C. Keys badalne par restart karein. Frontend ka code change ho to npm run dev dobara chalayein. Built site ko chalane ke liye npm start bhi hai.

Windows par pehli baar setup.bat aur phir start.bat bhi use kar sakte hain. Local Qwen model, GPU aur Python ki zarurat nahi hai. Browser ko purane GD Sabha server ki jagah naya app dikhane ke liye pehle purana server band karein.

## Pehla discussion

Home → Start practice → Create room → Enter lobby. Copy invite se dusre browser ko invite karein. Host Start discussion dabaye. Same device test ke liye incognito use karein. Alag laptop ya phone par localhost ka link kaam nahi karega. Unke liye accessible HTTPS deployment chahiye.

- Group discussion mein ek waqt par ek speaker hota hai. Start Speaking server lock leta hai; audio room server se sab participants tak relay hota hai. Baaki participants microphone locked dekhte hain, lekin hand raise kar sakte hain. Stop & Review lock turant release karta hai, recording/transcription ke finish hone ka wait nahi karta. Discussion room baaki turns ke liye active rehta hai.
- Host discussion end karta hai; har participant apne turns ko Gemini se privately analyze karne ke liye alag consent de sakta hai. Report tab tak wait karti hai jab tak unke turns transcribed ya corrected na hon. Sirf consenting participant ke apne turns Gemini ko bheje jaate hain; report account ke private progress mein save hoti hai. Gemini failure par report retry kar sakte hain.
- Speaking recording continuous one-second chunks mein hoti hai; silence ya fixed duration par stop nahi hoti. Transcript browser speech ya typing se bana sakte hain. Groq transcription ke liye key aur alag consent chahiye; recording application disk par save nahi hoti, aur upload limit 24 MB hai. Gemini individual turn feedback optional hai aur alag explicit consent leta hai. Dono AI requests next speaker ko block nahi karte. Mic alone ya Room chat scoring mein count nahi hoti.
- Camera lobby se live share hota hai. Camera band karke screen share kar sakte hain. Direct video ke liye public STUN use hota hai. Restricted networks par sab participants Relay video on karein. Optional self-hosted TURN settings .env.example mein hain.
- Har participant ko apne sent turns ka score milta hai. Host End for all & review kare. Baaki participants Finish & review karein. Tab close karne ya bina save kiye leave karne se current transcript ka report nahi banega.
- Report mein instant grammar suggestions aur Hinglish explanations common patterns par based hain. Consented solo/private group reports mein structured evaluation, skill scores, evidence, corrections aur practice plan hote hain. Group report mein listening aur teamwork apne turns se verify na ho paane par unscored rehte hain. Explain with Gemini selected turn, previous personal turn aur topic send karta hai. Full review button planned ideas aur apne last 40 turns ke aakhri 14,000 characters tak send karta hai. Solo practice ke follow-up ke liye recent 8 messages Gemini ko jaate hain. AI kabhi galat suggestion de sakta hai.
- Basic scores local NLP aur heuristic rules use karte hain. Weights 20/20/20/15/15/10 hain. Missing metrics exclude hoti hain. Listening keyword overlap ka estimate hai. WPM recording time par based hai, edited text se change ho sakta hai. Pronunciation aur actual confidence measure nahi hote. English rules sabse extensive hain.
- SQLite file sabha.db mein accounts, settings, room metadata, notes, personal turns aur requested reports store hote hain. Audio clips ko application disk par save nahi karti. Providers ki retention policy alag ho sakti hai. Profile export aur progress latest 100 sessions tak dikhate hain.
- Keys optional hain. Dono providers ki free quotas, geographic access aur model availability account par depend karti hain. Paid usage se bachne ke liye billing settings check karein. Agar model unavailable ho to .env mein apne provider dashboard ka supported GEMINI_MODEL ya GROQ_MODEL ID daalein. Server restart karein. Gemini/Groq errors ke baad typed participation aur local feedback available rahenge.

## Development

- frontend/src contains the React entry, discovery, account, live room, recording, reports and styles. frontend/public/assets contains bundled illustrations and fonts.
- backend/server.js provides Express, SQLite, sessions and Socket.IO. backend/profile.js handles account settings, SMTP recovery and administrator tools. backend/coach separates Gemini/Groq calls from local scoring and corrections.
- npm run build creates frontend/dist. npm run dev builds and serves this folder with the API on the same port. This command does not hot reload. npm test runs the Node test suite. Provider tests use mock HTTP responses. npm audit checks known package advisories.
- Account recovery needs SMTP_URL, SMTP_FROM and an accurate APP_URL. Register a trusted administrator first, verify the numeric user ID on their profile and set ADMIN_USER_ID in .env. Restart and open #admin. Never reserve a predictable future ID for an administrator.
- For public use configure HTTPS, WebSocket forwarding and a persistent private DB path. Keep keys, .env, raw database files, logs and backups out of source control. Add deployment-specific quota controls, moderation, privacy/consent review, backups and load tests. This single-server version has no distributed room coordination. Finished turns persist and can be recovered by rejoining an available room; disconnecting during a recording saves an incomplete turn and releases the speaker lock.
- For a clean installation use a new folder. No existing database or personal data is included. Avoid copying the older node_modules, model files or database into this version.

## Deployment

[Render and Vercel setup](DEPLOY.md)
