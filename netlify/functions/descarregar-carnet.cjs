const crypto = require('crypto');
const nodemailer = require('nodemailer');
const settings = require('../../src/data/settings.json');

function getSecret() {
  return process.env.SESSION_SECRET || process.env.EMAIL_PASS || 'afa-casanostra-default-secret-2026';
}

function signHmac(data) {
  return crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createChallengeToken(data, otpCode) {
  const payload = {
    ...data,
    exp: Date.now() + 10 * 60 * 1000 // 10 minuts
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = signHmac(`${payloadB64}.${otpCode}`);
  return `${payloadB64}.${sig}`;
}

function verifyChallengeToken(challengeToken, otpCode) {
  if (!challengeToken || !otpCode) return { valid: false, reason: 'missing' };
  const parts = String(challengeToken).split('.');
  if (parts.length !== 2) return { valid: false, reason: 'malformed' };

  const [payloadB64, sig] = parts;
  const cleanCode = String(otpCode).trim();
  const expectedSig = signHmac(`${payloadB64}.${cleanCode}`);

  if (!safeEqual(sig, expectedSig)) {
    return { valid: false, reason: 'invalid_code' };
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) {
      return { valid: false, reason: 'expired' };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: 'malformed' };
  }
}

function generarCorreuOtpHtml(nom, otpCode) {
  const salutacio = nom ? `Hola <strong>${nom}</strong>,` : 'Hola,';
  return `
<!DOCTYPE html>
<html lang="ca">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Validació de correu per al carnet - AFA Casa Nostra</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: Arial, Helvetica, sans-serif; -webkit-font-smoothing: antialiased;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 40px 10px;">
    <tr>
      <td align="center">
        <table width="600" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1); max-width: 600px; width: 100%;">
          <tr>
            <td align="center" style="background-color: #ffffff; padding: 30px; border-bottom: 4px solid #C4122E;">
              <a href="https://afacasanostra.cat" target="_blank">
                <img src="https://afacasanostra.cat/images/logo-afa-email.png" alt="AFA Casa Nostra" width="160" style="display: block; width: 160px; max-width: 100%; height: auto; border: 0;">
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px; line-height: 1.6; color: #334155; font-size: 16px;">
              <h1 style="color: #4B5154; font-size: 24px; margin-top: 0; margin-bottom: 20px; font-weight: bold;">Validació del Carnet Digital</h1>
              <p style="margin: 0 0 16px 0;">${salutacio}</p>
              <p style="margin: 0 0 24px 0;">Hem detectat que no teníem registrat el teu correu electrònic a la base de dades de l'AFA. Introdueix el següent codi de verificació a la pàgina del carnet per confirmar la teva adreça i descarregar el teu carnet digital:</p>
              
              <div style="background-color: #f1f5f9; border: 2px dashed #cbd5e1; border-radius: 12px; padding: 24px; text-align: center; margin: 0 0 24px 0;">
                <span style="font-family: 'Courier New', Courier, monospace; font-size: 38px; font-weight: bold; letter-spacing: 8px; color: #C4122E; display: inline-block;">${otpCode}</span>
              </div>

              <p style="margin: 0 0 20px 0; font-size: 14px; color: #64748b;">
                ⏳ Aquest codi és d'un sol ús i caduca en <strong>10 minuts</strong>.<br>
                Si no has sol·licitat aquesta operació, pots ignorar aquest missatge amb total seguretat.
              </p>
              <p style="margin: 30px 0 0 0; font-weight: bold; color: #4B5154;">La Junta de l'AFA Casa Nostra</p>
            </td>
          </tr>
          <tr>
            <td style="background-color: #4B5154; color: #f8fafc; text-align: center; padding: 30px 40px; font-size: 14px;">
              <p style="margin: 0 0 10px 0; font-weight: bold; color: #ffffff; font-size: 16px;">AFA Escola Casa Nostra</p>
              <p style="margin: 0 0 10px 0;">Banyoles</p>
              <p style="margin: 0 0 20px 0;">
                <a href="mailto:info@afacasanostra.cat" style="color: #FBB03B; text-decoration: none; font-weight: bold;">info@afacasanostra.cat</a>
              </p>
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 20px;">
                <tr><td style="border-top: 1px solid #71777A;"></td></tr>
              </table>
              <p style="margin: 0; font-size: 12px; color: #cbd5e1; line-height: 1.5;">
                Missatge automàtic per al carnet digital de socis de l'AFA.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendOtpEmail(toEmail, otpCode, nomMembre) {
  const htmlOtp = generarCorreuOtpHtml(nomMembre, otpCode);

  if (process.env.EMAIL_PASS) {
    const emailSender = process.env.EMAIL_FROM || 'info@afacasanostra.cat';
    const candidates = [
      ...new Set(
        [
          'afa@escolacasanostra.cat',
          process.env.EMAIL_USER,
          'info@afacasanostra.cat',
          'ampa.escolacasanostra@gmail.com',
          'adriaguixa@gmail.com'
        ].filter(Boolean)
      )
    ];

    const rawPass = process.env.EMAIL_PASS.trim();
    const cleanPass = rawPass.replace(/\s+/g, '');
    let lastErr = null;
    let sent = false;

    for (const candidateUser of candidates) {
      try {
        const transporter = nodemailer.createTransport(
          process.env.SMTP_HOST
            ? {
                host: process.env.SMTP_HOST,
                port: Number(process.env.SMTP_PORT || 465),
                secure: String(process.env.SMTP_PORT || '465') === '465',
                auth: { user: candidateUser, pass: rawPass }
              }
            : {
                service: 'gmail',
                auth: { user: candidateUser, pass: cleanPass }
              }
        );

        await transporter.sendMail({
          from: `"AFA Casa Nostra" <${emailSender}>`,
          replyTo: emailSender,
          to: toEmail,
          subject: `${otpCode} és el teu codi per activar el Carnet de l'AFA`,
          html: htmlOtp
        });
        sent = true;
        break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (!sent && lastErr) {
      throw lastErr;
    }
  } else {
    console.log(`[SIMULACIÓ OTP CARNET] Destinatari: ${toEmail} | Codi: ${otpCode}`);
  }
}

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if (c === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += c;
    }
  }
  result.push(current);
  return result;
}

async function logCarnetEvent({ codi, titulars, email, accio }) {
  if (!process.env.GOOGLE_SHEETS_WEBHOOK || !codi) return;
  try {
    await fetch(process.env.GOOGLE_SHEETS_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({
        action: 'logCarnetEvent',
        tabName: 'Registre Carnets',
        codi,
        titulars: Array.isArray(titulars) ? titulars : [],
        email: email || '',
        accio: accio || 'Carnet generat'
      })
    });
  } catch (err) {
    console.error("Error registrant esdeveniment de carnet a Google Sheets:", err);
  }
}

exports.handler = async function (event, context) {
  let body = {};
  if (event.httpMethod === 'POST' && event.body) {
    try {
      body = JSON.parse(event.body);
    } catch (e) {
      body = {};
    }
  }

  const action = body.action || (event.queryStringParameters && event.queryStringParameters.action) || 'check-or-download';

  // ----------------------------------------------------
  // ACCIÓ 3: REGISTRAR DESCÀRREGA D'IMATGE DEL CARNET
  // ----------------------------------------------------
  if (action === 'log-download') {
    if (body.codi) {
      await logCarnetEvent({
        codi: body.codi,
        titulars: body.titulars || [],
        email: body.email || '',
        accio: 'Imatge descarregada'
      });
    }
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true })
    };
  }

  // ----------------------------------------------------
  // ACCIÓ 2: VERIFICAR CODI OTP I DESAR A GOOGLE SHEETS
  // ----------------------------------------------------
  if (action === 'verify-and-register') {
    const { challengeToken, otpCode } = body;
    if (!challengeToken || !otpCode) {
      return {
        statusCode: 400,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ error: "Falta el codi de verificació o el testimoni." })
      };
    }

    const verification = verifyChallengeToken(challengeToken, otpCode);
    if (!verification.valid) {
      const msg = verification.reason === 'expired'
        ? "El codi ha caducat (vàlid durant 10 minuts). Si us plau, sol·licita'n un de nou."
        : "Codi de verificació incorrecte. Revisa els 6 dígits rebuts per correu.";
      return {
        statusCode: 400,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ error: msg })
      };
    }

    const payload = verification.payload;

    // Desem el correu a Google Sheets i registrem la generació del carnet en paral·lel
    const tasks = [
      logCarnetEvent({
        codi: payload.codi,
        titulars: payload.titulars || [],
        email: payload.email,
        accio: 'Carnet generat (correu verificat)'
      })
    ];

    if (process.env.GOOGLE_SHEETS_WEBHOOK) {
      tasks.push(
        fetch(process.env.GOOGLE_SHEETS_WEBHOOK, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify({
            action: 'updateMemberEmail',
            tabName: 'Any Actual',
            codi: payload.codi,
            memberIndex: payload.memberIndex,
            dni: payload.dni,
            email: payload.email
          })
        }).catch((sheetsError) => {
          console.error("Error al persistir el correu a Google Sheets:", sheetsError);
        })
      );
    }

    await Promise.allSettled(tasks);

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        valid: true,
        codi: payload.codi,
        titulars: payload.titulars || []
      })
    };
  }

  // ----------------------------------------------------
  // ACCIÓ 1: COMPROVAR DADES I DESCARREGAR / SOL·LICITAR OTP
  // ----------------------------------------------------
  const dni = body.dni || (event.queryStringParameters && event.queryStringParameters.dni);
  const email = body.email || (event.queryStringParameters && event.queryStringParameters.email);

  if (!dni || !email) {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Falten dades (DNI o Correu electrònic)." })
    };
  }

  const csvUrl = settings.socis_csv_url;
  if (!csvUrl || csvUrl.trim() === '') {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Sistema no configurat." })
    };
  }

  try {
    const response = await fetch(csvUrl);
    if (!response.ok) {
      throw new Error("No s'ha pogut descarregar el CSV de socis.");
    }
    const csvText = await response.text();

    const cleanDni = (val) => val ? String(val).trim().replace(/^"|"$/g, '').toLowerCase().replace(/[\s\-_]/g, '') : '';
    const cleanEmail = (val) => val ? String(val).trim().replace(/^"|"$/g, '').toLowerCase() : '';
    const cleanString = (val) => val ? String(val).trim().replace(/^"|"$/g, '').trim() : '';

    const inputDni = cleanDni(dni);
    const inputEmail = cleanEmail(email);

    if (!inputEmail.includes('@') || !inputEmail.includes('.')) {
      return {
        statusCode: 400,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ error: "Si us plau, introdueix un correu electrònic amb format vàlid." })
      };
    }

    const rows = csvText.split(/\r?\n/);

    let matchFound = false;
    let targetMemberIndex = 0; // 1 o 2
    let foundCodi = null;
    let titulars = [];
    let memberNom = '';
    let existingMemberEmail = '';

    for (let i = 0; i < rows.length; i++) {
      const line = rows[i].trim();
      if (!line) continue;

      const cols = parseCsvLine(line);
      if (cols.length >= 4) {
        const codi = cleanString(cols[0]);
        const nom1 = cleanString(cols[1]);
        const dni1 = cleanDni(cols[2]);
        const email1 = cleanEmail(cols[3]);

        let nom2 = '';
        let dni2 = '';
        let email2 = '';

        if (cols.length >= 7) {
          nom2 = cleanString(cols[4]);
          dni2 = cleanDni(cols[5]);
          email2 = cleanEmail(cols[6]);
        }

        if (inputDni === dni1) {
          matchFound = true;
          targetMemberIndex = 1;
          foundCodi = codi;
          memberNom = nom1;
          existingMemberEmail = email1;
          if (nom1) titulars.push(nom1);
          if (nom2) titulars.push(nom2);
          break;
        } else if (dni2 && inputDni === dni2) {
          matchFound = true;
          targetMemberIndex = 2;
          foundCodi = codi;
          memberNom = nom2;
          existingMemberEmail = email2;
          if (nom1) titulars.push(nom1);
          if (nom2) titulars.push(nom2);
          break;
        }
      }
    }

    // 1. Si el DNI no correspon a cap membre registrat
    if (!matchFound) {
      return {
        statusCode: 401,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ valid: false, error: "DNI o Correu incorrectes." })
      };
    }

    // 2. Si el membre ja té un correu registrat
    if (existingMemberEmail !== '') {
      if (inputEmail === existingMemberEmail) {
        // Coincideix exactament: registrem l'accés i concedim el carnet
        await logCarnetEvent({
          codi: foundCodi,
          titulars: titulars,
          email: inputEmail,
          accio: 'Carnet generat'
        });

        return {
          statusCode: 200,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ valid: true, codi: foundCodi, titulars: titulars })
        };
      } else {
        // El membre té correu però no coincideix amb l'introduït: error
        return {
          statusCode: 401,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ valid: false, error: "DNI o Correu incorrectes." })
        };
      }
    }

    // 3. Si el correu del membre està EN BLANC a la base de dades
    // Generem un codi OTP de 6 dígits i enviem correu per validar-lo abans de desar-lo
    const otpCode = String(crypto.randomInt(100000, 1000000));
    const challengeToken = createChallengeToken({
      codi: foundCodi,
      memberIndex: targetMemberIndex,
      dni: inputDni,
      email: inputEmail,
      titulars: titulars,
      nomMembre: memberNom
    }, otpCode);

    try {
      await sendOtpEmail(inputEmail, otpCode, memberNom);
    } catch (emailError) {
      console.error("Error enviant el correu OTP:", emailError);
      return {
        statusCode: 500,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ error: "No s'ha pogut enviar el correu de verificació. Torna-ho a provar en uns minuts." })
      };
    }

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        needsVerification: true,
        challengeToken: challengeToken,
        email: inputEmail,
        message: "Hem detectat que no teníem el teu correu registrat. T'hem enviat un codi de 6 dígits per verificar-lo i activar el teu carnet."
      })
    };

  } catch (error) {
    console.error("Error al backend:", error);
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Error intern connectant amb la base de dades." })
    };
  }
};
