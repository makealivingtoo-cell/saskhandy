import "dotenv/config";
import {createConnection} from "mysql2/promise";
if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
const db = await createConnection(process.env.DATABASE_URL);
try {
 await db.query("CREATE TABLE IF NOT EXISTS handyman_account_states (userId INT PRIMARY KEY,status ENUM('active','restricted','locked','suspended') NOT NULL DEFAULT 'active',reason VARCHAR(160) NOT NULL,message TEXT NOT NULL,expiresAt TIMESTAMP NULL,updatedBy INT NOT NULL,updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB");
 await db.query("CREATE TABLE IF NOT EXISTS handyman_account_events (id INT AUTO_INCREMENT PRIMARY KEY,userId INT NOT NULL,adminId INT NOT NULL,action ENUM('status','message','warning','note') NOT NULL,previousStatus ENUM('active','restricted','locked','suspended') NOT NULL,status ENUM('active','restricted','locked','suspended') NOT NULL,reason VARCHAR(160) NOT NULL,message TEXT NOT NULL,expiresAt TIMESTAMP NULL,createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,KEY handyman_account_events_user_idx(userId,id)) ENGINE=InnoDB");
 await db.query("CREATE TABLE IF NOT EXISTS external_job_completions (jobId INT PRIMARY KEY,bidId INT NOT NULL,handymanId INT NOT NULL,homeownerId INT NOT NULL,adminId INT NOT NULL,previousStatus ENUM('cancelled') NOT NULL,previousCancelReason VARCHAR(120),previousCancelDetails TEXT,previousCancelledAt TIMESTAMP NULL,jobAmount DECIMAL(10,2) NOT NULL,reason TEXT NOT NULL,createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,KEY external_completion_handyman_idx(handymanId,createdAt)) ENGINE=InnoDB");
 console.log("Handyman account management and external completion tables ready; no accounts or jobs changed.");
} finally { await db.end(); }
