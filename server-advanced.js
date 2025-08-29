const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const nodemailer = require('nodemailer');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs').promises;
const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

// Rate Limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 دقيقة
    max: 100 // حد أقصى 100 طلب لكل IP
});
app.use('/api/', limiter);

// تخزين البيانات في الذاكرة (يمكن استبدالها بقاعدة بيانات)
let emails = new Map();
let messages = new Map();

// نطاقات البريد المؤقت
const tempDomains = [
    'ahmed-x-temp.com',
    'temp-mail.ahmed-x.com',
    'disposable.ahmed-x.com',
    'throwaway.ahmed-x.com',
    'fakeinbox.ahmed-x.com'
];

// إنشاء بريد مؤقت
app.post('/api/emails', async (req, res) => {
    try {
        const { username, domain } = req.body;
        const email = `${username}@${domain}`;
        
        // التحقق من عدم وجود البريد مسبقاً
        if (emails.has(email)) {
            return res.status(400).json({ 
                error: 'البريد موجود مسبقاً',
                success: false 
            });
        }
        
        // إنشاء بريد جديد
        const emailData = {
            id: uuidv4(),
            email,
            username,
            domain,
            createdAt: new Date(),
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 ساعة
            isActive: true,
            messageCount: 0
        };
        
        emails.set(email, emailData);
        messages.set(email, []);
        
        console.log(`تم إنشاء بريد جديد: ${email}`);
        
        res.json({
            success: true,
            email: emailData.email,
            expiresAt: emailData.expiresAt,
            message: 'تم إنشاء البريد بنجاح!'
        });
        
    } catch (error) {
        console.error('خطأ في إنشاء البريد:', error);
        res.status(500).json({ 
            error: 'فشل في إنشاء البريد',
            success: false 
        });
    }
});

// جلب الرسائل لبريد معين
app.get('/api/emails/:email/messages', async (req, res) => {
    try {
        const { email } = req.params;
        const decodedEmail = decodeURIComponent(email);
        
        const emailData = emails.get(decodedEmail);
        if (!emailData) {
            return res.status(404).json({ 
                error: 'البريد غير موجود',
                success: false 
            });
        }
        
        const emailMessages = messages.get(decodedEmail) || [];
        
        // ترتيب الرسائل من الأحدث للأقدم
        const sortedMessages = emailMessages.sort((a, b) => b.timestamp - a.timestamp);
        
        res.json({
            success: true,
            email: emailData.email,
            messages: sortedMessages,
            total: sortedMessages.length,
            expiresAt: emailData.expiresAt,
            isActive: emailData.isActive
        });
        
    } catch (error) {
        console.error('خطأ في جلب الرسائل:', error);
        res.status(500).json({ 
            error: 'فشل في جلب الرسائل',
            success: false 
        });
    }
});

// استقبال رسالة جديدة (محاكاة)
app.post('/api/emails/:email/receive', async (req, res) => {
    try {
        const { email } = req.params;
        const decodedEmail = decodeURIComponent(email);
        const { from, subject, body, html, verificationCode } = req.body;
        
        const emailData = emails.get(decodedEmail);
        if (!emailData) {
            return res.status(404).json({ 
                error: 'البريد غير موجود',
                success: false 
            });
        }
        
        // إنشاء رسالة جديدة
        const newMessage = {
            id: uuidv4(),
            from: from || 'unknown@example.com',
            to: decodedEmail,
            subject: subject || 'رسالة جديدة',
            body: body || '',
            html: html || '',
            verificationCode: verificationCode || null,
            timestamp: new Date(),
            read: false,
            isVerification: !!verificationCode
        };
        
        // إضافة الرسالة
        const emailMessages = messages.get(decodedEmail) || [];
        emailMessages.push(newMessage);
        messages.set(decodedEmail, emailMessages);
        
        // تحديث عداد الرسائل
        emailData.messageCount = emailMessages.length;
        emails.set(decodedEmail, emailData);
        
        console.log(`تم استقبال رسالة جديدة لـ ${decodedEmail}: ${subject}`);
        
        res.json({
            success: true,
            message: 'تم استقبال الرسالة بنجاح',
            messageId: newMessage.id,
            verificationCode: verificationCode
        });
        
    } catch (error) {
        console.error('خطأ في استقبال الرسالة:', error);
        res.status(500).json({ 
            error: 'فشل في استقبال الرسالة',
            success: false 
        });
    }
});

// حذف رسالة
app.delete('/api/emails/:email/messages/:messageId', async (req, res) => {
    try {
        const { email, messageId } = req.params;
        const decodedEmail = decodeURIComponent(email);
        
        const emailData = emails.get(decodedEmail);
        if (!emailData) {
            return res.status(404).json({ 
                error: 'البريد غير موجود',
                success: false 
            });
        }
        
        // حذف الرسالة
        const emailMessages = messages.get(decodedEmail) || [];
        const filteredMessages = emailMessages.filter(msg => msg.id !== messageId);
        messages.set(decodedEmail, filteredMessages);
        
        // تحديث عداد الرسائل
        emailData.messageCount = filteredMessages.length;
        emails.set(decodedEmail, emailData);
        
        console.log(`تم حذف رسالة من ${decodedEmail}`);
        
        res.json({
            success: true,
            message: 'تم حذف الرسالة بنجاح'
        });
        
    } catch (error) {
        console.error('خطأ في حذف الرسالة:', error);
        res.status(500).json({ 
            error: 'فشل في حذف الرسالة',
            success: false 
        });
    }
});

// حذف بريد مؤقت
app.delete('/api/emails/:email', async (req, res) => {
    try {
        const { email } = req.params;
        const decodedEmail = decodeURIComponent(email);
        
        const emailData = emails.get(decodedEmail);
        if (!emailData) {
            return res.status(404).json({ 
                error: 'البريد غير موجود',
                success: false 
            });
        }
        
        // حذف البريد ورسائله
        emails.delete(decodedEmail);
        messages.delete(decodedEmail);
        
        console.log(`تم حذف البريد: ${decodedEmail}`);
        
        res.json({
            success: true,
            message: 'تم حذف البريد بنجاح'
        });
        
    } catch (error) {
        console.error('خطأ في حذف البريد:', error);
        res.status(500).json({ 
            error: 'فشل في حذف البريد',
            success: false 
        });
    }
});

// جلب إحصائيات
app.get('/api/stats', async (req, res) => {
    try {
        const totalEmails = emails.size;
        const activeEmails = Array.from(emails.values()).filter(email => email.isActive).length;
        const totalMessages = Array.from(messages.values()).reduce((total, msgList) => total + msgList.length, 0);
        
        res.json({
            success: true,
            stats: {
                totalEmails,
                activeEmails,
                totalMessages,
                domains: tempDomains
            }
        });
        
    } catch (error) {
        console.error('خطأ في جلب الإحصائيات:', error);
        res.status(500).json({ 
            error: 'فشل في جلب الإحصائيات',
            success: false 
        });
    }
});

// جلب النطاقات المتاحة
app.get('/api/domains', async (req, res) => {
    try {
        res.json({
            success: true,
            domains: tempDomains
        });
    } catch (error) {
        console.error('خطأ في جلب النطاقات:', error);
        res.status(500).json({ 
            error: 'فشل في جلب النطاقات',
            success: false 
        });
    }
});

// محاكاة استقبال رسالة تأكيد
app.post('/api/simulate-verification', async (req, res) => {
    try {
        const { email, code } = req.body;
        
        if (!email || !code) {
            return res.status(400).json({ 
                error: 'البريد والرمز مطلوبان',
                success: false 
            });
        }
        
        // محاكاة رسالة تأكيد
        const verificationMessage = {
            id: uuidv4(),
            from: 'noreply@example.com',
            to: email,
            subject: 'رمز التأكيد - AHMED x',
            body: `رمز التأكيد الخاص بك هو: ${code}`,
            html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; background: #f5f5f5;">
                    <h2 style="color: #333;">رمز التأكيد</h2>
                    <p>مرحباً،</p>
                    <p>رمز التأكيد الخاص بك هو:</p>
                    <div style="background: #fff; padding: 15px; border-radius: 5px; text-align: center; margin: 20px 0;">
                        <h1 style="color: #6366f1; font-size: 32px; margin: 0;">${code}</h1>
                    </div>
                    <p>استخدم هذا الرمز لإكمال عملية التسجيل.</p>
                    <p>شكراً لك،<br>فريق AHMED x</p>
                </div>
            `,
            verificationCode: code,
            timestamp: new Date(),
            read: false,
            isVerification: true
        };
        
        // إضافة الرسالة
        const emailMessages = messages.get(email) || [];
        emailMessages.push(verificationMessage);
        messages.set(email, emailMessages);
        
        // تحديث عداد الرسائل
        const emailData = emails.get(email);
        if (emailData) {
            emailData.messageCount = emailMessages.length;
            emails.set(email, emailData);
        }
        
        console.log(`تم محاكاة رسالة تأكيد لـ ${email}: ${code}`);
        
        res.json({
            success: true,
            message: 'تم إرسال رمز التأكيد بنجاح',
            messageId: verificationMessage.id,
            verificationCode: code
        });
        
    } catch (error) {
        console.error('خطأ في محاكاة رسالة التأكيد:', error);
        res.status(500).json({ 
            error: 'فشل في إرسال رمز التأكيد',
            success: false 
        });
    }
});

// Health Check
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'OK', 
        message: 'AHMED x Temp Mail Server is running!',
        timestamp: new Date(),
        version: '2.0.0'
    });
});

// Routes
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Error handling
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ 
        error: 'Something went wrong!',
        success: false 
    });
});

// Cleanup expired emails (every hour)
setInterval(async () => {
    try {
        const now = new Date();
        let deletedCount = 0;
        
        for (const [email, emailData] of emails.entries()) {
            if (emailData.expiresAt < now) {
                emails.delete(email);
                messages.delete(email);
                deletedCount++;
            }
        }
        
        if (deletedCount > 0) {
            console.log(`تم حذف ${deletedCount} بريد منتهي الصلاحية`);
        }
    } catch (error) {
        console.error('خطأ في تنظيف البريد المنتهي:', error);
    }
}, 60 * 60 * 1000); // كل ساعة

// Start server
app.listen(PORT, () => {
    console.log(`🚀 AHMED x Temp Mail Server v2.0 running on http://localhost:${PORT}`);
    console.log(`📧 Ready to generate and receive emails!`);
    console.log(`🔑 Verification codes system is active!`);
    console.log(`📊 Available domains: ${tempDomains.join(', ')}`);
});

module.exports = app; 