const functions = require('firebase-functions');
const admin = require('firebase-admin');
const nodemailer = require('nodemailer');
const QRCode = require('qrcode');
const { createCanvas, loadImage } = require('canvas');

// Initialize Firebase Admin SDK
admin.initializeApp();

// Mailgun credentials (use environment variables for safety)
const transporter = nodemailer.createTransport({
    host: 'smtp.mailgun.org',
    port: 587,
    secure: false, // true for 465, false for other ports
    auth: {
        user: process.env.MAILGUN_USER,
        pass: process.env.MAILGUN_PASS
    }
});

// Function to generate a QR code with the event title overlay
async function generateQrCodeWithText(qrCodeData, title) {
    // Create a canvas
    const canvas = createCanvas(400, 450); // Adjusted height to add space for the title text
    const ctx = canvas.getContext('2d');

    // Generate QR code and draw it on the canvas
    const qrCodeUrl = await QRCode.toDataURL(qrCodeData);
    const qrImage = await loadImage(qrCodeUrl);
    ctx.drawImage(qrImage, 0, 0, 400, 400);

    // Add the event title text below the QR code
    ctx.font = 'bold 20px Arial';
    ctx.fillStyle = '#000'; // Black text
    ctx.textAlign = 'center';
    ctx.fillText(title, 200, 430); // Positioned text below the QR code

    // Return the final image as a data URL
    return canvas.toDataURL();
}

// Function to send QR code email when a new user registers
exports.sendQrCodeEmail = functions.firestore
    .document('events/{eventId}/registered_users/{studentId}')
    .onCreate(async (snap, context) => {
        const userData = snap.data();
        const { email, studentId } = userData;
        const eventId = context.params.eventId;

        // Fetch the event data to get the title
        const eventRef = admin.firestore().collection('events').doc(eventId);
        const eventSnapshot = await eventRef.get();
        const title = eventSnapshot.exists ? eventSnapshot.data().title : `Event ${eventId}`;

        // Check if email exists
        if (!email) {
            console.log('No email provided for student:', studentId);
            return null;
        }

        try {
            // Generate QR code data (including title)
            const qrCodeData = JSON.stringify({ eventId, studentId, title });

            // Generate the QR code with the event title below it
            const qrCodeWithTextUrl = await generateQrCodeWithText(qrCodeData, title);

            // Set up email options
            const mailOptions = {
                from: '"PawsUp" <postmaster@pawsup.live>',
                to: email,
                subject: `Your Event QR Code for ${title}`,
                html: `<p>Thank you for registering for the event: ${title}!</p>
                       <p>Here is your QR code, which you will need to present at the event:</p>
                       <a href="${qrCodeWithTextUrl}" download="QRCode-${eventId}-${studentId}.png">
                           <img src="${qrCodeWithTextUrl}" alt="QR Code" />
                       </a>
                       <p>Click on the QR code to download it.</p>`
            };

            // Send the email using Mailgun
            await transporter.sendMail(mailOptions);
            console.log(`QR code email sent to ${email} for event ${eventId}`);

            return null;
        } catch (error) {
            // Log detailed error information for troubleshooting
            console.error('Error sending QR code email:', error);
            return null;
        }
    });
