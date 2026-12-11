# IT Register

### External Login compatibility

`lib/login-contract.ts` normalizes EduTrack's successful `{ success, token, user }`
response to the existing IT Register `{ success, data: { token, student } }`
contract. Both the website login and `POST /api/auth/login` use this adapter;
the latter still returns only the student's code, full name and email to the
calling website. The adapter also accepts the previous nested response format.

The browser retains minimal student display metadata alongside its existing
token so student codes survive reloads even when EduTrack's JWT contains
`userId` rather than student-specific claims. This metadata does not authorize
API requests. `GET /api/external/students/me` verifies the bearer token with
EduTrack's existing `/api/external/auth/validate-token` endpoint before fetching
that verified user's profile from `/api/external/users/{id}`. A client-supplied
user ID is never used to choose the account. Unavailable academic/profile fields
remain empty rather than using invented values.

`EDUTRACK_API_KEY` is mandatory on the IT Register server. The proxy no longer
falls back to a hardcoded sample key; missing configuration returns 503. Keep
the key out of public environment variables and client-side requests. Upstream
`error` messages and HTTP 429 are now handled by the client, and the proxy
preserves `Retry-After` and disables response caching.

Validation commands (Node.js 24 used for the native TypeScript test imports):

```powershell
npm run test:auth
npm run typecheck
npm run lint
npm run build
```

The existing profile-edit UI remains unchanged. This patch implements the
authenticated read endpoint only; saving profile changes still requires a
compatible authorized update endpoint in EduTrack and is outside the login fix.

## คู่มือเชื่อมระบบล็อกอินสำหรับเว็บไซต์อื่น

เว็บไซต์อื่นสามารถให้นักศึกษาเข้าสู่ระบบด้วยอีเมลและรหัสผ่านบัญชี EduTrack เดิมได้ โดยให้ backend ของเว็บไซต์เรียก `POST /api/auth/login` บน IT Register เมื่อ EduTrack ยืนยันบัญชีสำเร็จ IT Register จะส่งข้อมูลนักศึกษากลับมาให้ backend ของเว็บไซต์สร้างเซสชันของตัวเอง

```text
นักศึกษา → ฟอร์มล็อกอินของเว็บไซต์ → Backend ของเว็บไซต์
                                          ↓
                                   API ของ IT Register
                                          ↓
                                    ตรวจบัญชีกับ EduTrack
```

### 1. ตั้งค่า IT Register

สร้างคีย์สำหรับเชื่อมระบบด้วย Node.js แล้วเก็บค่าที่ได้ไว้ในระบบจัดการความลับหรือไฟล์ environment ฝั่งเซิร์ฟเวอร์

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

ตั้งค่าต่อไปนี้ใน `.env.local` สำหรับเครื่องพัฒนา หรือใน Environment Variables ของระบบที่ใช้ deploy แล้วเริ่มเซิร์ฟเวอร์ใหม่

```dotenv
EDUTRACK_API_KEY=<คีย์จริงที่ได้รับจาก EduTrack>
IT_REGISTER_LOGIN_API_KEY=<คีย์ที่สร้างในขั้นตอนก่อนหน้า>
# กำหนดเมื่อต้องการใช้ EduTrack คนละ deployment
# EDUTRACK_API_URL=https://your-edutrack-domain.example
```

- `EDUTRACK_API_KEY` ใช้ให้ IT Register เรียก EduTrack และอยู่ที่ backend ของ IT Register เท่านั้น
- `IT_REGISTER_LOGIN_API_KEY` ใช้ให้ backend ของเว็บไซต์อื่นเรียก IT Register ต้องใช้ค่าเดียวกันทั้งสองฝั่ง
- ค่าเริ่มต้นของ `EDUTRACK_API_URL` คือ `https://itpsru-edutrack.vercel.app`

สำหรับการทดสอบบนเครื่อง ให้รันคำสั่งต่อไปนี้และใช้ `http://localhost:3000` เป็น URL ของ IT Register หากเซิร์ฟเวอร์เริ่มบนพอร์ตอื่น ให้ใช้ URL ที่แสดงในเทอร์มินัล

```powershell
npm install
npm run dev
```

### 2. ตั้งค่าเว็บไซต์ที่จะเชื่อม

เพิ่มค่าต่อไปนี้ใน environment ของ backend เว็บไซต์ปลายทาง โดยเปลี่ยน URL เป็นโดเมนจริงของ IT Register

```dotenv
IT_REGISTER_BASE_URL=https://your-it-register-domain.example
IT_REGISTER_LOGIN_API_KEY=<ค่าเดียวกับ IT Register>
```

ให้หน้าเว็บส่งแบบฟอร์มไปยัง backend ของเว็บไซต์ตัวเอง แล้วให้ backend แนบคีย์เมื่อเรียก IT Register เก็บคีย์ไว้นอกโค้ดหน้าเว็บและตัวแปร `NEXT_PUBLIC_*` ใช้ HTTPS ทั้งจากหน้าเว็บถึง backend และระหว่าง backend ในระบบจริง เก็บรหัสผ่านไว้เฉพาะระหว่างประมวลผลคำขอ และตัดรหัสผ่านกับคีย์ออกจากบันทึกคำขอและระบบวิเคราะห์

### 3. ส่งคำขอล็อกอิน

| รายการ | ค่า |
| --- | --- |
| เมธอดและเส้นทาง | `POST /api/auth/login` |
| `Authorization` | `Bearer <IT_REGISTER_LOGIN_API_KEY>` |
| `Content-Type` | `application/json` |
| `email` | อีเมลของบัญชี EduTrack ในรูปแบบที่ถูกต้อง |
| `password` | รหัสผ่านเดิมของบัญชี EduTrack เป็นข้อความที่มีอย่างน้อย 1 ตัวอักษร |

```json
{
  "email": "student@example.com",
  "password": "example-password"
}
```

ตัวอย่างฟังก์ชัน JavaScript สำหรับเรียกจาก backend ฟังก์ชันนี้คืนสถานะ HTTP และผลลัพธ์สำหรับให้ตัวจัดการฟอร์มตัดสินใจว่าจะสร้างเซสชันหรือแจ้งข้อผิดพลาด

```js
async function verifyStudentLogin(email, password) {
  const baseUrl = process.env.IT_REGISTER_BASE_URL;
  const apiKey = process.env.IT_REGISTER_LOGIN_API_KEY;

  if (!baseUrl || !apiKey) {
    throw new Error("IT Register login configuration is missing");
  }

  const response = await fetch(new URL("/api/auth/login", baseUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ email, password }),
    signal: AbortSignal.timeout(35_000),
  });

  const result = await response.json();
  return { status: response.status, result };
}
```

ให้ตัวจัดการฟอร์มดักกรณีเชื่อมต่อไม่ได้ หมดเวลา หรืออ่าน JSON ไม่สำเร็จ แล้วแสดงข้อความให้ลองใหม่ภายหลัง ตรวจทั้ง `status === 200` และ `result.success === true` ก่อนสร้างเซสชัน

### 4. ใช้ผลลัพธ์สร้างเซสชัน

เมื่อล็อกอินสำเร็จ API ตอบ `200 OK` พร้อมข้อมูลดังนี้

```json
{
  "success": true,
  "data": {
    "student": {
      "studentCode": "65000000001",
      "fullName": "สมชาย ใจดี",
      "email": "student@example.com"
    }
  }
}
```

1. อ่านข้อมูลจาก `result.data.student` แล้วเชื่อมกับบัญชีในเว็บไซต์ด้วย `studentCode` ตามกติกาการผูกบัญชีของเว็บไซต์
2. กำหนดบทบาทและสิทธิ์จากข้อมูลของเว็บไซต์เอง เช่น สิทธิ์เข้าหน้าผู้ดูแล
3. ให้ backend สร้างเซสชันด้วยระบบล็อกอินของเว็บไซต์ หากใช้คุกกี้เซสชัน ให้ตั้ง `HttpOnly`, `Secure` ในระบบจริง และ `SameSite` ให้เหมาะกับเว็บไซต์
4. ให้เว็บไซต์จัดการวันหมดอายุของเซสชันและการออกจากระบบเอง การออกจากระบบจะสิ้นสุดเซสชันของเว็บไซต์นั้น

ผลลัพธ์มีเฉพาะรหัสนักศึกษา ชื่อเต็ม และอีเมล API ตอบพร้อม `Cache-Control: no-store`

### 5. จัดการข้อผิดพลาด

API ตอบข้อผิดพลาดเป็น JSON ที่มี `success: false` และ `message` ให้ backend ใช้สองค่านี้ร่วมกับสถานะ HTTP ในการวินิจฉัย และแสดงข้อความภาษาไทยที่เหมาะสมบนหน้าฟอร์ม

| สถานะ | ข้อความจาก API | สิ่งที่ควรตรวจ |
| --- | --- | --- |
| `400` | `A valid email and password are required` | ตรวจรูปแบบ JSON รูปแบบอีเมล และว่ากรอกรหัสผ่านแล้ว |
| `401` | `Invalid integration credentials` | ตรวจส่วนหัว `Authorization` และคีย์ทั้งสอง backend ให้ตรงกัน กรณีนี้เป็นการตั้งค่าระบบ |
| `401` | `Invalid email or password` | แจ้งให้ผู้ใช้ตรวจอีเมลและรหัสผ่าน EduTrack |
| `415` | `Expected application/json` | ส่งส่วนหัว `Content-Type: application/json` |
| `429` | `Too many login attempts` | แจ้งให้ผู้ใช้รอสักครู่ก่อนลองอีกครั้ง |
| `502` | `Login service is unavailable` หรือ `Invalid response from the login service` | ตรวจการเชื่อมต่อกับ EduTrack, URL ต้นทาง และรูปแบบข้อมูลตอบกลับ |
| `503` | `Login integration is unavailable` | ตรวจว่า IT Register มีทั้ง `EDUTRACK_API_KEY` และ `IT_REGISTER_LOGIN_API_KEY` แล้วเริ่มเซิร์ฟเวอร์ใหม่ |

หากได้ `404` ให้ตรวจโดเมน เส้นทาง และเวอร์ชันที่ deploy หากได้ `405` ให้ตรวจว่าใช้ `POST` การเปิด URL ในแถบที่อยู่ของเบราว์เซอร์จะส่ง `GET`

### 6. ตรวจการเชื่อมก่อนเปิดใช้

1. ใช้บัญชีทดสอบ EduTrack ที่ได้รับอนุญาต ล็อกอินผ่านฟอร์มจริงของเว็บไซต์ แล้วตรวจว่าได้รับ `200` และเข้าเส้นทางที่ต้องมีเซสชันได้
2. ทดสอบรหัสผ่านผิด แล้วตรวจว่าได้ `401` พร้อมข้อความแจ้งผู้ใช้ และไม่มีการสร้างเซสชัน
3. ทดสอบคีย์เชื่อมระบบผิดในสภาพแวดล้อมทดสอบ แล้วตรวจว่า backend ได้ `401` พร้อมข้อความ `Invalid integration credentials`
4. ออกจากระบบ แล้วตรวจว่าเส้นทางที่ต้องล็อกอินขอให้เข้าสู่ระบบอีกครั้ง
