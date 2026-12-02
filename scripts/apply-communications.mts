import "dotenv/config";
import {createConnection} from "mysql2/promise";
if(!process.env.DATABASE_URL)throw Error("DATABASE_URL required");
const db=await createConnection(process.env.DATABASE_URL);
try{
 await db.query("CREATE TABLE IF NOT EXISTS sms_messages (id VARCHAR(36) PRIMARY KEY,providerSid VARCHAR(40) UNIQUE,direction ENUM('inbound','outbound') NOT NULL,phone VARCHAR(16) NOT NULL,userId INT NULL,adminId INT NULL,label VARCHAR(80) NOT NULL,body TEXT NOT NULL,status VARCHAR(24) NOT NULL,errorCode VARCHAR(20) NULL,readAt TIMESTAMP NULL,createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,KEY sms_phone_created_idx(phone,createdAt),KEY sms_direction_created_idx(direction,createdAt)) ENGINE=InnoDB");
 await db.query("CREATE TABLE IF NOT EXISTS sms_suppressions (phone VARCHAR(16) PRIMARY KEY,stoppedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB");
 await db.query("CREATE TABLE IF NOT EXISTS communication_events (eventKey VARCHAR(160) PRIMARY KEY,status VARCHAR(16) NOT NULL DEFAULT 'claimed',createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB");
 await db.query("CREATE TABLE IF NOT EXISTS sms_cooldowns (phone VARCHAR(16) PRIMARY KEY,lastAt TIMESTAMP NULL) ENGINE=InnoDB");
 console.log("Communication tables ready; existing data unchanged.");
}finally{await db.end();}
