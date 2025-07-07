const express = require('express')
const cors = require('cors')
const app = express()
const port = process.env.POST || 5000

//middleware

app.use(cors())
app.use(express.json())

app.get("/",(req,res)=>{
    res.send("this is server side")
})

app.listen(port,()=>{
    console.log(`this is server link http://localhost:${port}`)
})