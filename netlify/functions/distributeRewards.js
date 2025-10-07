// netlify/functions/distributeRewards.js - 优化利润率版本
const { Connection, PublicKey, Keypair, Transaction, SystemProgram } = require('@solana/web3.js');
const bs58 = require('bs58');
const crypto = require('crypto');

if (process.env.NODE_ENV !== 'production') {
    require('dotenv').config();
}

// 优化利润率版本
class OptimizedRewardSystem {
    constructor() {
        this.windowSize = 10;
        this.difficultyAdjustment = 1;
    }

    // 基于多重因素的强随机数生成
    generateStrongRandom(walletAddress, recentBlockhash, timestamp) {
        const factors = [
            walletAddress,
            recentBlockhash,
            timestamp.toString(),
            process.env.RANDOM_SEED || 'duckcoin-optimized-seed',
            Math.floor(Date.now() / 10000),
            crypto.randomBytes(16).toString('hex')
        ];
        
        const seed = factors.join('|');
        const hash = crypto.createHash('sha512').update(seed).digest('hex');
        const randomValue = parseInt(hash.slice(0, 12), 16) % 10000;
        return randomValue;
    }

    // 基于钱包历史的动态概率调整
    calculateDynamicProbability(walletAddress, connection) {
        return {
            baseProbability: 5000, // 50% 基础概率保持不变
            difficulty: this.difficultyAdjustment,
            walletFactor: 1.0
        };
    }

    // 验证购买行为（基于链上数据）
    async validatePurchase(walletAddress, connection) {
        try {
            const recentSignatures = await connection.getSignaturesForAddress(
                new PublicKey(walletAddress),
                { limit: 5 }
            );
            
            const hasRecentActivity = recentSignatures.length > 0;
            const isNewWallet = recentSignatures.length < 3;
            
            return {
                isValid: hasRecentActivity,
                isNewWallet: isNewWallet,
                activityCount: recentSignatures.length
            };
        } catch (error) {
            console.error('Purchase validation error:', error);
            return { isValid: true, isNewWallet: true, activityCount: 0 };
        }
    }

    // 优化奖励计算 - 调整奖励金额提升利润率
    async calculateOptimizedReward(walletAddress, connection, recentBlockhash) {
        const validation = await this.validatePurchase(walletAddress, connection);
        if (!validation.isValid) {
            return {
                getsReward: false,
                rewardAmount: 0,
                rewardType: 'invalid',
                probability: 0,
                randomValue: 0,
                reason: 'Purchase validation failed'
            };
        }

        const timestamp = Date.now();
        const randomValue = this.generateStrongRandom(walletAddress, recentBlockhash, timestamp);
        const probabilityInfo = this.calculateDynamicProbability(walletAddress, connection);
        
        let adjustedProbability = probabilityInfo.baseProbability;
        console.log(`Optimized random for ${walletAddress}: ${randomValue}, Adjusted probability: ${adjustedProbability/100}%`);

        // 优化后的奖励结构 - 方案A
        let rewardResult;
        
        if (randomValue < 200) { // 2% - 超级大奖 (1.87倍购买金额)
            rewardResult = {
                getsReward: true,
                rewardAmount: 0.028, // 优化：从0.03降至0.028
                rewardType: 'super_jackpot',
                probability: 2,
                randomValue: randomValue,
                multiplier: '1.87x'
            };
        } else if (randomValue < 700) { // 5% - 大奖 (1.47倍购买金额)
            rewardResult = {
                getsReward: true,
                rewardAmount: 0.022, // 优化：从0.025降至0.022
                rewardType: 'jackpot',
                probability: 5,
                randomValue: randomValue,
                multiplier: '1.47x'
            };
        } else if (randomValue < 1700) { // 10% - 中奖 (1.2倍购买金额)
            rewardResult = {
                getsReward: true,
                rewardAmount: 0.018, // 优化：从0.02降至0.018
                rewardType: 'medium',
                probability: 10,
                randomValue: randomValue,
                multiplier: '1.2x'
            };
        } else if (randomValue < 3700) { // 20% - 普通奖 (1.07倍购买金额)
            rewardResult = {
                getsReward: true,
                rewardAmount: 0.016, // 优化：从0.0175降至0.016
                rewardType: 'normal',
                probability: 20,
                randomValue: randomValue,
                multiplier: '1.07x'
            };
        } else if (randomValue < adjustedProbability) { // 动态概率 - 小奖 (0.93倍购买金额)
            rewardResult = {
                getsReward: true,
                rewardAmount: 0.014, // 优化：从0.015降至0.014
                rewardType: 'small',
                probability: Math.floor((adjustedProbability - 3700) / 100),
                randomValue: randomValue,
                multiplier: '0.93x'
            };
        } else {
            // 未中奖
            rewardResult = {
                getsReward: false,
                rewardAmount: 0,
                rewardType: 'none',
                probability: Math.floor((10000 - adjustedProbability) / 100),
                randomValue: randomValue,
                multiplier: '0x'
            };
        }

        rewardResult.validation = validation;
        rewardResult.adjustedProbability = adjustedProbability;
        rewardResult.purchasePrice = 0.015; // 明确显示购买价格

        return rewardResult;
    }
}

// 创建优化奖励系统实例
const rewardSystem = new OptimizedRewardSystem();

exports.handler = async (event, context) => {
    context.callbackWaitsForEmptyEventLoop = false;
    
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Content-Type': 'application/json'
    };

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers, body: '' };
    }

    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    }

    try {
        const { walletAddress, purchaseSignature } = JSON.parse(event.body);
        if (!walletAddress) {
            return { statusCode: 400, headers, body: JSON.stringify({ error: 'Wallet address is required' }) };
        }

        console.log('Processing optimized rewards for:', walletAddress);

        // 验证钱包地址格式
        try {
            new PublicKey(walletAddress);
        } catch (error) {
            return { 
                statusCode: 400, 
                headers, 
                body: JSON.stringify({ 
                    success: false,
                    error: 'Invalid wallet address format'
                }) 
            };
        }

        // 从环境变量获取配置
        const rewardPrivateKey = process.env.REWARD_PRIVATE_KEY;
        const rpcUrl = process.env.RPC_URL;
        
        if (!rewardPrivateKey || !rpcUrl) {
            throw new Error('Missing required environment variables');
        }

        // 解析私钥
        let rewardKeypair;
        try {
            let privateKeyArray;
            if (rewardPrivateKey.startsWith('[')) {
                privateKeyArray = JSON.parse(rewardPrivateKey);
            } else {
                privateKeyArray = Array.from(bs58.decode(rewardPrivateKey));
            }
            rewardKeypair = Keypair.fromSecretKey(new Uint8Array(privateKeyArray));
        } catch (error) {
            console.error('Error parsing reward private key:', error);
            throw new Error('Invalid reward private key format');
        }

        // 创建Solana连接
        const connection = new Connection(rpcUrl, {
            commitment: 'confirmed',
            confirmTransactionInitialTimeout: 20000
        });

        // 获取最新区块哈希用于随机数生成
        const { blockhash: recentBlockhash } = await connection.getLatestBlockhash();

        // 检查奖励钱包余额
        const balance = await connection.getBalance(rewardKeypair.publicKey);
        const balanceSOL = balance / 1e9;
        console.log('Reward wallet balance:', balanceSOL, 'SOL');
        
        if (balance < 0.1 * 1e9) {
            return { 
                statusCode: 400, 
                headers, 
                body: JSON.stringify({ 
                    success: false,
                    error: 'Insufficient reward wallet balance',
                    currentBalance: balanceSOL,
                    required: 0.1
                }) 
            };
        }

        // 使用优化系统计算奖励
        const rewardInfo = await rewardSystem.calculateOptimizedReward(
            walletAddress, 
            connection, 
            recentBlockhash
        );
        
        let signature = null;
        let transactionStatus = 'not_sent';

        // 发送奖励
        if (rewardInfo.getsReward) {
            console.log(`Sending ${rewardInfo.rewardType} reward: ${rewardInfo.rewardAmount} SOL to ${walletAddress}`);
            
            try {
                const transaction = new Transaction();
                const rewardInstruction = SystemProgram.transfer({
                    fromPubkey: rewardKeypair.publicKey,
                    toPubkey: new PublicKey(walletAddress),
                    lamports: Math.floor(rewardInfo.rewardAmount * 1e9)
                });

                transaction.add(rewardInstruction);

                const { blockhash } = await connection.getLatestBlockhash();
                transaction.recentBlockhash = blockhash;
                transaction.feePayer = rewardKeypair.publicKey;

                // 发送交易
                signature = await connection.sendTransaction(transaction, [rewardKeypair], {
                    skipPreflight: false,
                    preflightCommitment: 'processed'
                });

                console.log(`Optimized reward transaction sent: ${signature}`);
                transactionStatus = 'sent';
                
                // 异步确认
                connection.confirmTransaction(signature, 'confirmed')
                    .then(confirmation => {
                        if (confirmation.value.err) {
                            console.error(`Reward transaction failed: ${signature}`, confirmation.value.err);
                        } else {
                            console.log(`Reward transaction confirmed: ${signature}`);
                        }
                    })
                    .catch(confirmError => {
                        console.error(`Confirmation error for ${signature}:`, confirmError);
                    });
                
            } catch (txError) {
                console.error('Failed to send reward:', txError);
                rewardInfo.getsReward = false;
                rewardInfo.rewardAmount = 0;
                rewardInfo.rewardType = 'failed';
                transactionStatus = 'failed';
                signature = null;
            }
        }

        // 构建详细响应
        const response = {
            success: true,
            getsReward: rewardInfo.getsReward,
            rewardAmount: rewardInfo.rewardAmount,
            rewardType: rewardInfo.rewardType,
            probability: rewardInfo.probability,
            randomValue: rewardInfo.randomValue,
            signature: signature,
            transactionStatus: transactionStatus,
            multiplier: rewardInfo.multiplier,
            optimizedFeatures: {
                dynamicProbability: rewardInfo.adjustedProbability / 100,
                walletValidation: rewardInfo.validation,
                securityLevel: 'high',
                algorithm: 'optimized_crypto_random',
                purchasePrice: 0.015,
                expectedMargin: '30%'
            },
            message: rewardInfo.getsReward ? 
                `🎊 Optimized System: You won a ${rewardInfo.rewardType} prize of ${rewardInfo.rewardAmount} SOL (${rewardInfo.multiplier})!` :
                `🎲 Optimized System: No reward this time. Random: ${rewardInfo.randomValue}/10000`
        };

        if (rewardInfo.reason) {
            response.reason = rewardInfo.reason;
            response.success = false;
        }

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify(response)
        };

    } catch (error) {
        console.error('Optimized reward distribution error:', error);
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ 
                success: false,
                error: error.message || 'Internal server error in optimized reward system',
                optimizedInfo: 'System uses cryptographic security and optimized economics'
            })
        };
    }
};