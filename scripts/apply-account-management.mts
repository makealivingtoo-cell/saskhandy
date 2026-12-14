import "dotenv/config";
import {createConnection} from "mysql2/promise";
if (!process.env.DATABASE_URL) throw Error("DATABASE_URL required");
const db = await createConnection(process.env.DATABASE_URL);
try {
 await db.query("CREATE TABLE IF NOT EXISTS handyman_account_states (userId INT PRIMARY KEY,status ENUM('active','restricted','locked','suspended') NOT NULL DEFAULT 'active',reason VARCHAR(160) NOT NULL,message TEXT NOT NULL,expiresAt TIMESTAMP NULL,updatedBy INT NOT NULL,updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP) ENGINE=InnoDB");
 await db.query("CREATE TABLE IF NOT EXISTS handyman_account_events (id INT AUTO_INCREMENT PRIMARY KEY,userId INT NOT NULL,adminId INT NOT NULL,action ENUM('status','message','warning','note') NOT NULL,previousStatus ENUM('active','restricted','locked','suspended') NOT NULL,status ENUM('active','restricted','locked','suspended') NOT NULL,reason VARCHAR(160) NOT NULL,message TEXT NOT NULL,expiresAt TIMESTAMP NULL,createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,KEY handyman_account_events_user_idx(userId,id)) ENGINE=InnoDB");
 console.log("Handyman account management tables ready; no accounts changed.");
} finally { await db.end(); }
