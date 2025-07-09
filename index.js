const express = require('express')
const cors = require('cors')
const app = express()
const port = process.env.POST || 5000
const { MongoClient, ServerApiVersion } = require('mongodb');
require('dotenv').config()

//middleware

app.use(cors())
app.use(express.json())

app.get("/",(req,res)=>{
    res.send("this is server side")
})



const uri = `mongodb+srv://${process.env.DB_USER_NAME}:${process.env.DB_PASS}@webdevwithraseldb.abql54r.mongodb.net/?retryWrites=true&w=majority&appName=WebDevWithRaselDB`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
    const database = client.db('pet_adaptionDB')
    const userCollection = database.collection('user')
  try {
    //store user
    app.post('/user_store',async(req,res)=>{
        const userinfo = req.body
        const email = userinfo.email
        const filter = {
            email
        }
        const userExisit = await userCollection.findOne(filter)
        if(userExisit){
            return res.send({message: "user Already Store"})
        }
        const userRes = await userCollection.insertOne(userinfo)
        res.status(201).send(userRes)
    })
   
    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    // console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
   
  }
}
run().catch(console.dir);


app.listen(port,()=>{
    console.log(`this is server link http://localhost:${port}`)
})

